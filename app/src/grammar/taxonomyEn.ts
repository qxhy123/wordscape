// 新概念英语四册统一语法主类归并映射（将 3,600+ 原始细粒度标签聚合成 6 大支柱 · 32 个标准专题）
import { createTaxonomy, type Pillar } from "./taxonomy";

const PILLARS: Pillar[] = [
  {
    id: 'tense',
    title: '一、时态与体',
    topics: [
      {id: 'present-simple', label: '一般现在时', match: /一般现在|第三人称单数|现在时态|习惯性动作/},
      {id: 'past-simple', label: '一般过去时', match: /一般过去|过去习惯|used to|过去式/},
      {id: 'future', label: '将来与过去将来', match: /将来|be going to|will|shall|about to/i},
      {id: 'progressive', label: '进行时（现在/过去/完成进行）', match: /进行时|进行体/},
      {id: 'present-perfect', label: '现在完成时', match: /现在完成|since|for.*时长|已经.*完成/},
      {id: 'past-perfect', label: '过去完成时', match: /过去完成|过去的过去/}
    ]
  },
  {
    id: 'voice-modal',
    title: '二、语态、情态与虚拟',
    topics: [
      {id: 'passive', label: '被动语态', match: /被动/},
      {id: 'modal', label: '情态动词与情态推测', match: /情态|must|can|could|may|might|should|ought|need|have to|be able to|推测|推断|许可|能力/i},
      {id: 'subjunctive', label: '虚拟语气与反事实', match: /虚拟|反事实|wish|if only|would rather|as if|as though/i}
    ]
  },
  {
    id: 'clauses',
    title: '三、从句体系',
    topics: [
      {id: 'relative', label: '关系从句（定语从句）', match: /关系从句|定语从句|关系代词|关系副词|which|who|whose|whom|where引导/i},
      {id: 'nominal', label: '名词性从句（宾语/主语/同位语/内容）', match: /名词性|内容从句|宾语从句|主语从句|表语从句|同位语从句|嵌入问句|间接问句|whether|what引导/i},
      {id: 'adv-time', label: '时间状语从句', match: /时间状语从句|时间从句|when|while|before|after|until|till|as soon as|no sooner|hardly/i},
      {id: 'adv-cond', label: '条件状语从句', match: /条件状语从句|条件从句|条件句|unless|if条件|provided|supposing/i},
      {id: 'adv-cause-res', label: '原因、结果与目的从句', match: /原因状语|原因从句|结果状语|结果从句|目的从句|so\.\.\.that|such\.\.\.that|because|for分句|since原因/i},
      {id: 'adv-conc', label: '让步与对比从句', match: /让步|转折|对比从句|although|though|even if|even though|however|whatever|no matter|whereas/i},
      {id: 'adv-manner-comp', label: '方式与比较从句', match: /方式状语从句|比较状语从句|比较从句|as.*as|than从句/i}
    ]
  },
  {
    id: 'nonfinite',
    title: '四、非谓语动词',
    topics: [
      {id: 'infinitive', label: '不定式结构', match: /不定式|to do|too.*to|enough.*to/i},
      {id: 'gerund', label: '动名词结构', match: /动名词|-ing名词|V-ing作/i},
      {id: 'participle', label: '现在/过去分词与独立主格', match: /分词|独立主格|伴随状语|悬垂修饰/}
    ]
  },
  {
    id: 'sentence-patterns',
    title: '五、核心句型与特殊句式',
    topics: [
      {id: 'core-pattern', label: '系表结构、双宾与宾语补足语', match: /系表|表语|系动词|双宾|宾语补|宾补|补足语|同位语(?!从句)/},
      {id: 'causative', label: '使役与感官结构', match: /使役|感官动词|have.*done|make.*do|let/i},
      {id: 'coordination', label: '并列句与并列谓语', match: /并列|分句并列|neither.*nor|either.*or|not only|both.*and/i},
      {id: 'existential-it', label: '存在句（There be）与形式主语 it', match: /存在句|there\s*be|形式主语|形式宾语|虚指it|天气|时间表达/i},
      {id: 'interrogative-imp', label: '疑问句、祈使句与感叹句', match: /疑问|问句|祈使|感叹|反意疑问|附加疑问|回答|简答|称呼语|打招呼|告别|请求|礼貌/},
      {id: 'inversion-emph-ellip', label: '倒装、强调、否定与省略', match: /倒装|强调|分裂句|省略|否定|插入语|前置|后置|悬置/},
      {id: 'speech', label: '直接引语与间接引语', match: /引语|转述|报道动词/}
    ]
  },
  {
    id: 'lexis-modifiers',
    title: '六、词法、修饰与高频搭配',
    topics: [
      {id: 'verb-prep', label: '短语动词与动词介词搭配', match: /短语动词|动词.*搭配|介词补|搭配|固定表达|习语|惯用|动宾/},
      {id: 'comparison', label: '比较级与最高级', match: /比较级|最高级|原级比较|程度副词|比较结构/},
      {id: 'noun-article', label: '名词、冠词、数量与主谓一致', match: /名词|冠词|不可数|可数|复数|所有格|主谓一致|数量|数词|分数|量词|日期|星期|月份|国籍|职业|颜色/},
      {id: 'pronoun-det', label: '代词指代与限定词', match: /代词|限定词|物主|指示|反身|不定代词|one替代|it指代|所有形容词/},
      {id: 'prep-adv', label: '介词短语、时间与地点状语', match: /介词|状语|副词|修饰|定语|频率|时长|地点|方位|方向|方式|工具|材料/},
      {id: 'dialogue-pragmatics', label: '日常交际与对话功能表达', match: /对话|短答|致谢|道歉|问候|介绍|称谓|交际|建议|邀请|购物|点餐|电话|寒暄|拒绝|应答|安慰|祝愿|感叹词|叹词|语气词/},
      {id: 'lexis-pragmatics', label: '缩略、构词与语境选义', match: /缩略|缩写|构词|复合词|词义|语境|词性|辨析|语气|礼貌|委婉|修辞|比喻|拟人|反讽|夸张|表达|句型|结构/}
    ]
  }
];

export const taxonomyEn = createTaxonomy(PILLARS, "lexis-pragmatics");
