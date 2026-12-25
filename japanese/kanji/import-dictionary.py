#!/usr/bin/env python3
"""Import the official KANJIDIC2 character data without inventing readings.

Only the derived character dictionary and requested small candidate subset are
written into the repository. Full XML and download evidence stay in /tmp.
"""

import argparse
import collections
import datetime
import gzip
import hashlib
import json
import pathlib
import re
import urllib.request
import xml.etree.ElementTree as ET


ROOT = pathlib.Path(__file__).resolve().parents[2]
OUTPUT = pathlib.Path(__file__).resolve().parent / 'source' / 'kanjidic.json'
DOWNLOAD_URL = 'https://www.edrdg.org/pub/Nihongo/kanjidic2.xml.gz'
JMDICT_URL = 'https://www.edrdg.org/pub/Nihongo/JMdict_e.gz'
LICENCE_URL = 'https://www.edrdg.org/edrdg/licence.html'
ARCHIVE_URL = 'https://www.edrdg.org/pub/Nihongo/'
BOOKS = (
    'beginner-1', 'beginner-2', 'intermediate-1', 'intermediate-2',
    'advanced-1', 'advanced-2'
)
REFERENCE_FORMS = {
    '专': '専', '东': '東', '别': '別', '动': '動',
    '头': '頭', '权': '権', '请': '請', '车': '車'
}
XML_LANG = '{http://www.w3.org/XML/1998/namespace}lang'
COURSE_WORD_EXCEPTIONS = {
    '遣隋使': ('advanced-1', 'L03', 'L03-S050'),
    '新疆ウイグル自治区': ('advanced-2', 'L21', 'L21-S065')
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def unique(values):
    return list(dict.fromkeys(values))


def download(url, file, refresh=False):
    if file.exists() and not refresh:
        return file.read_bytes()
    request = urllib.request.Request(url, headers={
        'User-Agent': 'NewConceptLocalDictionaryImporter/1.0'
    })
    with urllib.request.urlopen(request, timeout=90) as response:
        if response.status != 200:
            raise ValueError(f'{url}: HTTP {response.status}')
        data = response.read()
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_bytes(data)
    return data


def is_han(character):
    point = ord(character)
    return (
        0x3400 <= point <= 0x4DBF or 0x4E00 <= point <= 0x9FFF or
        0xF900 <= point <= 0xFAFF or 0x20000 <= point <= 0x323AF
    )


def group_data(group):
    readings = [
        {'value': node.text, 'type': node.get('r_type'),
         **({'onType': node.get('on_type')} if node.get('on_type') else {}),
         **({'status': node.get('r_status')} if node.get('r_status') else {})}
        for node in group.findall('reading')
        if node.get('r_type') in ('ja_on', 'ja_kun') and node.text
    ]
    meanings = collections.defaultdict(list)
    for node in group.findall('meaning'):
        if node.text:
            meanings[node.get('m_lang', 'en')].append(node.text)
    return {
        'on': unique(node['value'] for node in readings if node['type'] == 'ja_on'),
        'kun': unique(node['value'] for node in readings if node['type'] == 'ja_kun'),
        'meaningsEn': unique(meanings['en']),
        'meaningsZh': unique(meanings['zh']),
        'readings': readings
    }


def parse_kanjidic(xml_bytes):
    root = ET.fromstring(xml_bytes)
    if root.tag != 'kanjidic2':
        raise ValueError('Expected a KANJIDIC2 XML document.')
    header = {node.tag: node.text for node in root.find('header')}
    characters = {}
    meaning_languages = collections.Counter()
    reading_types = collections.Counter()
    for node in root.findall('character'):
        literal = node.findtext('literal')
        if not literal or len(literal) != 1 or literal in characters:
            raise ValueError(f'Invalid or duplicate literal: {literal!r}')
        groups = [group_data(group) for group in node.findall('reading_meaning/rmgroup')]
        for value in node.findall('reading_meaning/rmgroup/meaning'):
            meaning_languages[value.get('m_lang', 'en')] += 1
        for value in node.findall('reading_meaning/rmgroup/reading'):
            reading_types[value.get('r_type')] += 1
        characters[literal] = {
            'literal': literal,
            'unicode': f'U+{ord(literal):04X}',
            'on': unique(reading for group in groups for reading in group['on']),
            'kun': unique(reading for group in groups for reading in group['kun']),
            'nanori': unique(value.text for value in node.findall('reading_meaning/nanori') if value.text),
            'meaningsEn': unique(meaning for group in groups for meaning in group['meaningsEn']),
            'meaningsZh': unique(meaning for group in groups for meaning in group['meaningsZh']),
            'strokeCounts': [int(value.text) for value in node.findall('misc/stroke_count')],
            'grade': int(node.findtext('misc/grade')) if node.findtext('misc/grade') else None,
            'readingMeaningGroups': groups
        }
    return header, characters, meaning_languages, reading_types


def course_coverage(characters):
    all_characters = set()
    books = {}
    occurrences = collections.defaultdict(list)
    symbol_occurrences = []
    for book in BOOKS:
        file = ROOT / 'japanese' / book / 'source' / 'lessons.json'
        raw = file.read_bytes()
        source = json.loads(raw)
        literals = set()
        for lesson in source['lessons']:
            for sentence in lesson['sentences']:
                text = sentence['text']
                found = set(character for character in text if is_han(character))
                literals.update(found)
                for literal in found - characters.keys():
                    occurrences[literal].append({
                        'bookId': book, 'lessonId': lesson['id'],
                        'sentenceId': sentence['id'], 'text': text
                    })
                if '々' in text:
                    symbol_occurrences.append({
                        'bookId': book, 'lessonId': lesson['id'],
                        'sentenceId': sentence['id'], 'text': text
                    })
        all_characters.update(literals)
        books[book] = {
            'sourceFile': f'japanese/{book}/source/lessons.json',
            'sourceSHA256': digest(raw),
            'uniqueHan': len(literals),
            'dictionaryMatched': len(literals & characters.keys()),
            'dictionaryMissing': sorted(literals - characters.keys())
        }
    missing = sorted(all_characters - characters.keys())
    return {
        'courseUniqueHan': len(all_characters),
        'dictionaryMatched': len(all_characters & characters.keys()),
        'dictionaryMissing': missing,
        'books': books,
        'missingDetails': [{
            'literal': literal,
            'unicode': f'U+{ord(literal):04X}',
            'status': 'not-in-kanjidic2',
            'courseContext': '原文中的中文引文或中文品牌字形，未将其静默换成日文字形。',
            'referenceJapaneseForm': REFERENCE_FORMS.get(literal),
            'referenceIsNotReadingAssignment': True,
            'on': [], 'kun': [], 'nanori': [],
            'note': '不把参照字形的音训机械复制到原文字形；词语、品牌、成语须按课程整词读音处理。',
            'occurrences': occurrences[literal]
        } for literal in missing],
        'orthographicSymbols': [{
            'literal': '々',
            'status': 'iteration-mark-not-a-kanji-entry',
            'note': '表示重复前一个汉字；读音随所在整词决定，不作为固定读音的独立汉字。',
            'occurrenceCount': len(symbol_occurrences),
            'examples': symbol_occurrences[:5]
        }]
    }


def import_characters(cache, refresh):
    packed = download(DOWNLOAD_URL, cache / 'kanjidic2.xml.gz', refresh)
    xml_bytes = gzip.decompress(packed)
    (cache / 'kanjidic2.xml').write_bytes(xml_bytes)
    licence_bytes = download(LICENCE_URL, cache / 'licence.html', refresh)
    header, characters, languages, reading_types = parse_kanjidic(xml_bytes)
    if len(characters) < 12000:
        raise ValueError('The full KANJIDIC2 download appears incomplete.')
    text = xml_bytes.decode('utf-8')
    start = text.index('<!DOCTYPE')
    end = text.index(']>', start) + 2
    document = {
        'metadata': {
            'schemaVersion': 1,
            'name': 'KANJIDIC2',
            'copyright': 'James William BREEN and the Electronic Dictionary Research and Development Group',
            'attribution': 'Kanji dictionary data is derived from KANJIDIC2, compiled by Jim Breen and maintained by the Electronic Dictionary Research and Development Group (EDRDG).',
            'sourceUrl': DOWNLOAD_URL,
            'sourceIndexUrl': ARCHIVE_URL,
            'convertedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'header': header,
            'compressedSHA256': digest(packed),
            'xmlSHA256': digest(xml_bytes),
            'compressedBytes': len(packed),
            'xmlBytes': len(xml_bytes),
            'characterCount': len(characters),
            'license': {
                'identifier': 'CC-BY-SA-4.0',
                'url': 'https://creativecommons.org/licenses/by-sa/4.0/',
                'edrdgStatementUrl': LICENCE_URL,
                'edrdgStatementSHA256': digest(licence_bytes),
                'edrdgStatementHtml': licence_bytes.decode('utf-8'),
                'derivedDataLicense': 'CC-BY-SA-4.0',
                'licenseScope': 'The KANJIDIC2-derived dictionary fields. Course-source sentence quotations retain their existing rights and are not relicensed by this import.',
                'changes': 'XML converted to JSON; Japanese on/kun/name readings, English/Chinese meaning fields, stroke counts and grade selected; course coverage annotations added. No readings or translations invented.'
            },
            'documentation': {
                'source': 'The internal DTD embedded in this same XML release.',
                'embeddedDtd': text[start:end],
                'separateDtdDownloadUsed': False
            },
            'meaningLanguagesInSource': dict(languages),
            'readingTypesInSource': dict(reading_types),
            'entriesWithoutJapaneseOnOrKun': sum(not entry['on'] and not entry['kun'] for entry in characters.values()),
            'entriesWithoutEnglishMeaning': sum(not entry['meaningsEn'] for entry in characters.values()),
            'readingPolicy': [
                '音读on、训读kun和名乘nanori分栏保留。它们是字典候选，不是课程整词读音的替代。',
                '保留训读中的送假名分隔点和前后连字符；不把い.きる自动当作汉字生单独读いきる。',
                '不把pinyin、韩语或越南语读音当作日语读音；不把英文释义冒充中文释义。',
                '多音字、连浊、促音变化、熟字训及人名读音须回到实际词语核对，不拆分整词读音来分配给单字。',
                '原文旧字、异体字及中文引文字形照留；缺字不凭相似字或简繁转换自动补音。'
            ],
            'updateProcedure': 'Run python3 japanese/kanji/import-dictionary.py --refresh to download the latest official source and regenerate; review coverage changes before use.'
        },
        'coverage': course_coverage(characters),
        'characters': characters
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(document, ensure_ascii=False, indent=2) + '\n')
    return document


def download_jmdict(cache, refresh):
    packed = download(JMDICT_URL, cache / 'JMdict_e.gz', refresh)
    xml_bytes = gzip.decompress(packed)
    file = cache / 'JMdict_e.xml'
    file.write_bytes(xml_bytes)
    return file, {
        'url': JMDICT_URL, 'compressedBytes': len(packed), 'xmlBytes': len(xml_bytes),
        'compressedSHA256': digest(packed), 'xmlSHA256': digest(xml_bytes)
    }


def priority_rank(priorities):
    for rank, name in enumerate(('ichi1', 'news1', 'spec1', 'gai1', 'ichi2', 'news2', 'spec2', 'gai2')):
        if name in priorities:
            return rank
    frequencies = [int(value[2:]) for value in priorities if re.fullmatch(r'nf\d+', value)]
    return 8 + min(frequencies, default=100) / 100


def supplementary_candidates(file, inventory_file, output, source_metadata):
    inventory_bytes = inventory_file.read_bytes()
    inventory = json.loads(inventory_bytes)
    targets = inventory if isinstance(inventory, list) else inventory['coverage']['missingCharacters']
    if not all(isinstance(character, str) and len(character) == 1 for character in targets):
        raise ValueError('Expected a character list or inventory.coverage.missingCharacters to contain individual characters.')
    if len(targets) != len(set(targets)):
        raise ValueError('Target character list must not contain duplicates.')
    try:
        inventory_label = str(inventory_file.relative_to(ROOT))
    except ValueError:
        inventory_label = str(inventory_file)
    target_set = set(targets)
    course_exceptions = {}
    for expression, (book, lesson_id, sentence_id) in COURSE_WORD_EXCEPTIONS.items():
        source_file = ROOT / 'japanese' / book / 'source' / 'lessons.json'
        raw = source_file.read_bytes()
        course = json.loads(raw)
        sentence = next(sentence for lesson in course['lessons'] if lesson['id'] == lesson_id
                        for sentence in lesson['sentences'] if sentence['id'] == sentence_id)
        if expression not in sentence['text']:
            raise ValueError(f'Course exception {expression} is not literal in {sentence_id}.')
        course_exceptions[expression] = {
            'bookId': book, 'lessonId': lesson_id, 'sentenceId': sentence_id,
            'text': sentence['text'], 'sourceSHA256': digest(raw),
            'expressionIsLiteral': True,
            'readingIsDictionaryVerifiedNotSourceFurigana': True
        }
    # These glyphs occur inside explicit Chinese quotations or a Chinese brand.
    # A Japanese example from a similar-looking reference form is not a match.
    chinese_context_forms = set(REFERENCE_FORMS) | {'气'}
    pools = {character: {} for character in targets}
    entry_count = 0
    applicable_pairs = 0
    forbidden_misc = {
        'archaic', 'obsolete term', 'obscure term', 'rare term', 'dated term',
        'historical term', 'vulgar expression or word', 'derogatory',
        'organization name', 'company name', 'product name',
        'work of art, literature, music, etc. name',
        'place name', 'surname', 'given name or forename, gender not specified',
        'full name of a particular person', 'person name', 'unclassified name'
    }
    for _, entry in ET.iterparse(file, events=('end',)):
        if entry.tag != 'entry':
            continue
        entry_count += 1
        entry_id = entry.findtext('ent_seq')
        headwords = entry.findall('k_ele')
        senses = entry.findall('sense')
        inherited_pos = []
        indexed_senses = []
        for sense_index, sense in enumerate(senses, start=1):
            declared_pos = [value.text for value in sense.findall('pos')]
            if declared_pos:
                inherited_pos = declared_pos
            indexed_senses.append((sense_index, sense, inherited_pos[:]))
        for headword_node in headwords:
            headword = headword_node.findtext('keb') or ''
            matching = (set(headword) & target_set) - chinese_context_forms
            course_evidence = course_exceptions.get(headword)
            if not matching or (len(headword) > 8 and not course_evidence):
                continue
            headword_info = [value.text for value in headword_node.findall('ke_inf')]
            # Do not advertise an obsolete/irregular orthography as a common
            # spelling simply because a modern spelling shares its reading.
            if headword_info:
                continue
            headword_priority = [value.text for value in headword_node.findall('ke_pri')]
            for reading_index, reading_node in enumerate(entry.findall('r_ele'), start=1):
                reading = reading_node.findtext('reb') or ''
                restrictions = [value.text for value in reading_node.findall('re_restr')]
                reading_info = [value.text for value in reading_node.findall('re_inf')]
                if reading_node.find('re_nokanji') is not None:
                    continue
                if restrictions and headword not in restrictions:
                    continue
                if not re.fullmatch(r'[ぁ-ゖァ-ヺー・]+', reading) or len(reading) > 14:
                    continue
                if any(value != 'gikun (meaning as reading) or jukujikun (special kanji reading)' for value in reading_info):
                    continue
                valid_senses = []
                for sense_index, sense, pos in indexed_senses:
                    sense_headwords = [value.text for value in sense.findall('stagk')]
                    sense_readings = [value.text for value in sense.findall('stagr')]
                    if sense_headwords and headword not in sense_headwords:
                        continue
                    if sense_readings and reading not in sense_readings:
                        continue
                    misc = [value.text for value in sense.findall('misc')]
                    forbidden_here = forbidden_misc & set(misc)
                    if course_evidence:
                        forbidden_here -= {'historical term', 'place name'}
                    if (forbidden_here or (any('name' in value for value in misc) and not course_evidence)
                            or any('proper' in value for value in pos)):
                        continue
                    glosses = [value.text for value in sense.findall('gloss')
                               if value.get(XML_LANG, 'eng') == 'eng' and value.text]
                    if not glosses:
                        continue
                    valid_senses.append({
                        'senseIndex': sense_index, 'meaningsEn': glosses,
                        'pos': pos, 'misc': misc,
                        'headwordRestrictions': sense_headwords,
                        'readingRestrictions': sense_readings
                    })
                if not valid_senses:
                    continue
                reading_priority = [value.text for value in reading_node.findall('re_pri')]
                priorities = unique(headword_priority + reading_priority)
                first_sense = valid_senses[0]
                usually_kana = 'word usually written using kana alone' in first_sense['misc']
                score = (
                    max(priority_rank(headword_priority), priority_rank(reading_priority)),
                    priority_rank(headword_priority) + priority_rank(reading_priority),
                    1 if usually_kana else 0,
                    len(headword), len(reading), int(entry_id), reading_index
                )
                applicable_pairs += 1
                candidate = {
                    'id': f'{entry_id}-{reading_index}',
                    'kind': 'course-word-dictionary-reading' if course_evidence else 'supplementary-dictionary-example',
                    'fromCourse': bool(course_evidence),
                    'readingFromCourse': False,
                    'entryId': entry_id,
                    'readingIndex': reading_index,
                    'expression': headword,
                    'reading': reading,
                    'meaningsEn': first_sense['meaningsEn'],
                    'sourceUrl': JMDICT_URL,
                    'pos': first_sense['pos'],
                    'misc': first_sense['misc'],
                    'senseIndex': first_sense['senseIndex'],
                    'otherApplicableSenseCount': len(valid_senses) - 1,
                    'headwordPriorities': headword_priority,
                    'readingPriorities': reading_priority,
                    'priority': priorities,
                    'restrictionEvidence': {
                        'readingHeadwordRestrictions': restrictions,
                        'readingIsKanaOnly': False,
                        'senseHeadwordRestrictions': first_sense['headwordRestrictions'],
                        'senseReadingRestrictions': first_sense['readingRestrictions'],
                        'headwordInfo': headword_info,
                        'readingInfo': reading_info
                    },
                    'usuallyWrittenKana': usually_kana,
                    'usageWarnings': (["所选词头或读音没有常用优先级，不能自动称为常用词。"]
                                      if not headword_priority or not reading_priority else [])
                                     + (["字典标为通常用假名书写。"] if usually_kana else [])
                                     + (["历史用语；因课程原文实际包含此完整词语而保留。"]
                                        if 'historical term' in first_sense['misc'] else []),
                    'wholeWordReadingOnly': True,
                    'reviewStatus': 'candidate-needs-context-review',
                    'rank': list(score),
                    'note': '完整词语的字典读音；没有拆分为其中单字的读音。不是课程原文词语，也不声称第一义就是课程句中义；优先级分别来自所选词头和读音，不保证每个词头读音组合都是常用词。'
                }
                if course_evidence:
                    candidate['courseEvidence'] = course_evidence
                    candidate['note'] = '课程原文包含此完整词语；读音由JMdict词条核对，并非宣称原书已注假名。词读音不拆给单字；历史名称、地名保留原文用法。'
                for character in matching:
                    pair = (entry_id, reading_index)
                    old = pools[character].get(pair)
                    if old is None or score < tuple(old['rank']):
                        pools[character][pair] = candidate
        entry.clear()
    selected = {}
    for character in targets:
        candidates = sorted(pools[character].values(), key=lambda value: tuple(value['rank']))[:3]
        selected[character] = candidates
    document = {
        'metadata': {
            'kind': 'supplementary-dictionary-example-candidates',
            'generatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'source': {'name': 'JMdict_e', **source_metadata},
            'copyright': 'James William BREEN and the Electronic Dictionary Research and Development Group',
            'license': 'CC-BY-SA-4.0', 'licenseUrl': LICENCE_URL,
            'inventoryFile': inventory_label,
            'inventorySHA256': digest(inventory_bytes),
            'entriesScanned': entry_count,
            'applicableWordReadingPairs': applicable_pairs,
            'targetCount': len(targets),
            'coveredCount': sum(bool(value) for value in selected.values()),
            'maximumExamplesPerCharacter': 3,
            'courseWordExceptions': course_exceptions,
            'characterOnlyFallbacks': {
                '趙': {
                    'status': 'no-jmdict-headword-containing-this-glyph',
                    'dictionary': 'KANJIDIC2', 'on': ['チョウ', 'ジョウ', 'キョウ'],
                    'note': '这是单字字典音读参考。课文仅写趙副工場長，未据此推定姓氏或全名的唯一读法；JMdict词例留空。'
                }
            } if '趙' in target_set else {},
            'selectionPolicy': [
                '只为库存中没有课程词读音的字提候选，保留字形，完整JMdict仅留临时缓存。',
                '比较词头与读音各自的ichi1、news1等优先级，再偏向正常汉字写法和短词；未把优先级自动称为词频排名。',
                '尊重re_restr、re_nokanji、stagk、stagr；排除专名、罕见/过时义项及标记为检索用、罕见或不规则的字形读音。',
                '只同词头和读音对应才保留，义项保存限制与多义数量；候选仍须人工按用途复核。',
                '词读音绝不拆给单字。中文引文字形不据日文字形自动配词，缺候选明确留空。'
            ]
        },
        'byCharacter': selected,
        'missing': [key for key, value in selected.items() if not value]
    }
    output.write_text(json.dumps(document, ensure_ascii=False, indent=2) + '\n')
    return document


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=pathlib.Path, default=pathlib.Path('/tmp/newconcept-kanji'))
    parser.add_argument('--refresh', action='store_true', help='Fetch the latest official files instead of reusing the cache.')
    parser.add_argument('--with-jmdict', action='store_true', help='Also cache the official English JMdict XML in /tmp for later vocabulary candidate selection.')
    parser.add_argument('--candidates-from', type=pathlib.Path, help='Read a character list or inventory and write at most three JMdict word candidates per uncovered character into source/supplementary-candidates.json.')
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    document = import_characters(args.cache, args.refresh)
    result = {
        'ok': True,
        'output': str(OUTPUT.relative_to(ROOT)),
        'characters': document['metadata']['characterCount'],
        'dictionaryVersion': document['metadata']['header'],
        'courseUniqueHan': document['coverage']['courseUniqueHan'],
        'courseMatched': document['coverage']['dictionaryMatched'],
        'courseMissing': document['coverage']['dictionaryMissing']
    }
    if args.with_jmdict or args.candidates_from:
        file, metadata = download_jmdict(args.cache, args.refresh)
        result['jmdictCached'] = str(file)
        result['jmdictSource'] = metadata
        if args.candidates_from:
            output = OUTPUT.parent / 'supplementary-candidates.json'
            candidates = supplementary_candidates(file, args.candidates_from.resolve(), output, metadata)
            result['supplementaryCandidates'] = {
                'output': str(output),
                'targetCount': candidates['metadata']['targetCount'],
                'coveredCount': candidates['metadata']['coveredCount'],
                'withoutCandidates': candidates['missing']
            }
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
