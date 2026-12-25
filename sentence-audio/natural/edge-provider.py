"""Natural en-US Ava voice transport using edge-tts 7.3.1 protocol helpers."""
import asyncio
import html
import json
import urllib.request
import unicodedata

import aiohttp
import edge_tts
from edge_tts import communicate as protocol

PROFILE = {
    'provider': 'Microsoft Edge Read Aloud',
    'name': 'en-US-AvaNeural',
    'locale': 'en-US',
    'outputFormat': 'audio-24khz-48kbitrate-mono-mp3',
    'rate': '+0%',
    'pitch': '+0Hz',
    'volume': '+0%',
}
ENDPOINT = 'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1'
PINNED_CLIENT = '7.3.1'
TRANSPORT_ROUTE = 'direct'


def text_key(text):
    return ''.join(character for character in unicodedata.normalize('NFKC', text).casefold()
                   if character.isalnum())


def validate_text(text):
    if not isinstance(text, str) or not text.strip() or len(text) > 3500:
        raise ValueError('A speech segment must be nonempty and at most 3500 characters')
    if protocol.remove_incompatible_characters(text) != text:
        raise ValueError('Speech text contains characters the provider would remove')
    escaped = protocol.escape(text)
    if len(escaped.encode('utf8')) >= 4096:
        raise ValueError('Approved escaped text must remain below 4096 UTF8 bytes')
    chunks = list(protocol.split_text_by_byte_length(escaped, 4096))
    if len(chunks) != 1 or chunks[0].decode('utf8') != escaped:
        raise ValueError('Provider would split or change approved speech text')
    return chunks[0]


def checked_headers(block,request_id):
    headers={}
    for line in block.split(b'\r\n'):
        if not line:continue
        if b':' not in line:raise ValueError('Malformed synthesis header')
        key,value=line.split(b':',1)
        if key in headers:raise ValueError('Duplicate synthesis header')
        headers[key]=value
    if headers.get(b'X-RequestId')!=request_id.encode('ascii'):
        raise ValueError('Synthesis response belongs to a different or missing request ID')
    return headers


class Connection:
    """One sequential synthesis stream per worker, reusing its websocket."""
    def __init__(self, transport_route=TRANSPORT_ROUTE):
        if edge_tts.__version__ != PINNED_CLIENT:
            raise ValueError(f'Use edge-tts=={PINNED_CLIENT}; protocol helpers are pinned')
        self.session = None
        self.websocket = None
        if transport_route not in ('direct','system-proxy'):
            raise ValueError('Unrecognized transport route')
        self.transport_route = transport_route
        self.proxy = urllib.request.getproxies().get('https') if transport_route=='system-proxy' else None
        self.connections = 0
        self.turns = 0

    async def close(self):
        if self.websocket is not None:
            await self.websocket.close()
            self.websocket = None
        if self.session is not None:
            await self.session.close()
            self.session = None

    async def connect(self):
        if self.websocket is not None and not self.websocket.closed:
            return
        await self.close()
        self.session = aiohttp.ClientSession(trust_env=False,
            timeout=aiohttp.ClientTimeout(total=None, sock_connect=15, sock_read=60))
        self.websocket = await self.session.ws_connect(
            f'{protocol.WSS_URL}&ConnectionId={protocol.connect_id()}'
            f'&Sec-MS-GEC={protocol.DRM.generate_sec_ms_gec()}'
            f'&Sec-MS-GEC-Version={protocol.SEC_MS_GEC_VERSION}',
            compress=15, proxy=self.proxy,
            headers=protocol.DRM.headers_with_muid(protocol.WSS_HEADERS),
            ssl=protocol._SSL_CTX)
        self.connections += 1

    async def synthesize(self, text):
        approved = validate_text(text)
        await self.connect()
        config = protocol.TTSConfig(PROFILE['name'], PROFILE['rate'], PROFILE['volume'],
                                    PROFILE['pitch'], 'WordBoundary')
        request_id = protocol.connect_id()
        await self.websocket.send_str(
            f'X-Timestamp:{protocol.date_to_string()}\r\nContent-Type:application/json; charset=utf-8\r\n'
            'Path:speech.config\r\n\r\n' + json.dumps({'context':{'synthesis':{'audio':{
                'metadataoptions':{'sentenceBoundaryEnabled':'false','wordBoundaryEnabled':'true'},
                'outputFormat':PROFILE['outputFormat']}}}}, separators=(',',':')) + '\r\n')
        await self.websocket.send_str(protocol.ssml_headers_plus_data(
            request_id, protocol.date_to_string(), protocol.mkssml(config, approved)))
        audio, boundaries = [], []
        validated_messages=0
        stream_id=None
        started=False
        ended = False
        while not ended:
            message = await self.websocket.receive(timeout=65)
            if message.type == aiohttp.WSMsgType.TEXT:
                encoded = message.data.encode('utf8')
                boundary=encoded.find(b'\r\n\r\n')
                if boundary<0:raise ValueError('Missing synthesis header separator')
                headers=checked_headers(encoded[:boundary],request_id)
                data=encoded[boundary+4:]
                validated_messages+=1
                path = headers.get(b'Path')
                if path == b'turn.end':
                    if not started:raise ValueError('Synthesis ended before turn.start')
                    ended = True
                elif path == b'turn.start':
                    if started:raise ValueError('Duplicate turn.start')
                    started=True
                elif path == b'audio.metadata':
                    if not started:raise ValueError('Metadata received before turn.start')
                    for item in json.loads(data)['Metadata']:
                        if item['Type'] in ('WordBoundary','SentenceBoundary'):
                            value = item['Data']
                            boundaries.append({'type':item['Type'], 'offset':value['Offset'],
                                'duration':value['Duration'], 'text':html.unescape(value['text']['Text'])})
                        elif item['Type'] != 'SessionEnd':
                            raise ValueError('Unknown synthesis metadata type')
                elif path != b'response':
                    raise ValueError('Unknown synthesis message path')
            elif message.type == aiohttp.WSMsgType.BINARY:
                if len(message.data)<2:
                    raise ValueError('Invalid audio packet header')
                length = int.from_bytes(message.data[:2],'big')
                if length+2>len(message.data):
                    raise ValueError('Invalid audio packet length')
                headers=checked_headers(message.data[2:length+2],request_id)
                data=message.data[length+2:]
                validated_messages+=1
                if not started:raise ValueError('Audio received before turn.start')
                if not headers.get(b'X-StreamId'):raise ValueError('Missing audio stream ID')
                if stream_id is None:stream_id=headers[b'X-StreamId']
                if headers[b'X-StreamId']!=stream_id:raise ValueError('Audio stream ID changed within one sentence')
                if headers.get(b'Path') != b'audio':
                    raise ValueError('Unexpected binary packet')
                content_type = headers.get(b'Content-Type')
                if content_type == b'audio/mpeg' and data:
                    audio.append(data)
                elif not (content_type is None and not data):
                    raise ValueError('Unexpected audio content type or empty audio data')
            else:
                raise ConnectionError(f'Synthesis websocket ended before turn.end ({message.type})')
        if not audio or not boundaries:
            raise ValueError('Missing complete audio or word-boundary metadata')
        reconstructed = ''.join(item['text'] for item in boundaries)
        if text_key(text) != text_key(reconstructed):
            raise ValueError('Provider word-boundary alphanumeric content differs from approved input')
        previous_offset=-1
        for item in boundaries:
            if not isinstance(item['offset'],int) or not isinstance(item['duration'],int) or item['offset']<0 or item['offset']<previous_offset or item['duration']<0:
                raise ValueError('Invalid or decreasing word-boundary timing')
            previous_offset=item['offset']
        self.turns += 1
        return b''.join(audio), {'endpoint':ENDPOINT, 'requestId':request_id,
            'voice':dict(PROFILE), 'client':f'edge-tts {PINNED_CLIENT} protocol helpers',
            'completeTurnReceived':True, 'singleApprovedTextChunk':True,
            'wordBoundaryTextMatchesInput':True, 'wordBoundaries':boundaries,
            'boundaryText':reconstructed,'comparisonNormalization':'NFKC casefold alphanumeric sequence; excludes punctuation and whitespace, not an ASR correctness judgment',
            'wordBoundaryCount':len(boundaries),'wordBoundaryTimingMonotonic':True,
            'boundaryEndSeconds':max(item['offset']+item['duration'] for item in boundaries)/10000000,
            'allResponseRequestIdsMatched':True,'validatedMessageCount':validated_messages,
            'audioPacketCount':len(audio),'streamId':stream_id.decode('ascii'),
            'transportRoute':self.transport_route,'environmentProxyDisabled':True}
