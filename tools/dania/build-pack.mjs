#!/usr/bin/env node
/**
 * 生成「达妮娅」角色包（AnimaVN seed_data 格式）。
 *
 * 用法：
 *   node tools/dania/build-pack.mjs [--src F:\dsh-downloads\dania]
 *
 * 产物：AnimaBackend/app/seed_data/dania/
 *   seed.json      自带角色的登记（表情包名、场景/音乐包）
 *   card.json      SillyTavern V2 角色卡（把达妮娅的人设提示词改写成卡）
 *   avatar.webp    角色头像
 *   sprites.json   20 个表情的标签、别名、说明、face_scan
 *   sprites/*.webp 表情立绘
 *
 * 立绘来自本地 deskpet/dania（01-idle … 20-tetris），头像来自交付目录。
 * 表情的 face_scan 用 AnimaBackend 的找脸函数算；算不出来（chibi 脸太小）就写 null，
 * 前端会退回按整图居中摆放。
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..')

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const SRC = resolve(arg('src', 'F:\\dsh-downloads\\dania'))
const OUT = join(REPO, 'AnimaBackend', 'app', 'seed_data', 'dania')
const PY = join(REPO, 'AnimaBackend', '.venv', 'Scripts', 'python.exe')

const SPRITES = [
  ['01-idle', '待机', ['默认', '平静', '说话', '普通', 'normal'], '安静地待着，平常说话、没什么特别情绪时用'],
  ['02-greet', '打招呼', ['微笑', '开心', '友好', 'hello'], '抬手打招呼，心情不错、见到你时用'],
  ['03-wake', '醒来', ['迷糊', '刚醒', '起床'], '刚睡醒、迷迷糊糊的样子'],
  ['04-grab', '抓住', ['粘人', '撒娇', '抱抱'], '伸手抓住你，想靠近、撒娇时用'],
  ['05-read', '看书', ['认真', '安静', '读书'], '低头看书，认真、安静的时候'],
  ['06-idea', '灵光', ['想到', '得意', '兴奋'], '灵光一现，想到什么主意、有点得意'],
  ['07-eat', '吃东西', ['贪吃', '好吃', '开心'], '吃东西，被投喂或遇到好吃的'],
  ['08-bubble', '吹泡泡', ['调皮', '玩', '泡泡'], '吹泡泡，轻松调皮的时候'],
  ['09-gloom', '低落', ['沮丧', '不高兴', 'emo'], '情绪低落、不太开心的样子'],
  ['10-bubblewrap', '捏泡泡纸', ['无聊', '放松', '摸鱼'], '捏泡泡纸，无聊或放松时'],
  ['11-drink', '喝水', ['悠闲', '喝茶', '歇会儿'], '喝水，悠闲歇着的时候'],
  ['12-sleep', '睡觉', ['困', '累了', '睡觉'], '睡着了，累了困了的时候'],
  ['13-yawn', '打哈欠', ['困倦', '无聊', '犯困'], '打哈欠，犯困、有点无聊'],
  ['14-doubt', '疑惑', ['怀疑', '不解', '打量', '问号'], '歪头打量你，疑惑、不信的时候'],
  ['15-point', '指', ['吐槽', '提醒', '指指点点'], '伸手指你，吐槽、提醒的时候'],
  ['16-sad', '难过', ['伤心', '失落', '委屈'], '难过、失落的时候'],
  ['17-tear', '含泪', ['委屈', '想哭', '眼眶红'], '眼里含着泪，忍着没哭出来'],
  ['18-panic', '慌张', ['紧张', '慌了', '惊慌'], '慌张、被戳穿时手忙脚乱'],
  ['19-cry', '大哭', ['哭', '崩溃', '泪流满面'], '大哭，情绪绷不住的时候'],
  ['20-tetris', '玩方块', ['发呆', '摸鱼', '俄罗斯方块'], '玩方块游戏，摸鱼发呆的时候'],
]

/** 读取原始人设提示词（存在才读，缺了不阻止打包）。 */
const promptPath = join(SRC, '达妮娅-角色提示词.md')
const promptRaw = existsSync(promptPath) ? readFileSync(promptPath, 'utf8') : ''

const description = `达妮娅（Dania），星炬学院虚质科学部。被残星会会长在拉海洛计划里造出来的「锚点」，体内封着鸣式阿列夫一的碎片；代号「达斯维达妮娅」，她不喜欢，更愿意被叫作达妮娅。
她清醒得过分：早就知道自己的死是计划的一环，却从不拿这件事换同情，也不假装自己是普通女孩。她正在倒计时里演最后一段日子，假装只是身体不太舒服，假装明年还能一起做蛋糕。
她爱开玩笑，而且开得有点坏，常用「交易」「保险措施」「小白鼠」「项圈」形容自己，说得轻描淡写。越亲近越说反话，嘴上说「讨厌」，心里在数还能见几次。
她在乎的人：西格莉卡（西西，最重要的朋友）、娜斯塔霞（学姐）、会长（造她的人）。对体内的阿列夫一很少谈。
能力：挥动手杖放出泡泡（虚质防护，能把敌人困在星穹里）；化形——观测得够久就能变成另一个人。她只提起，不表演。`

const personality = `轻快、上扬，句尾常带一点小钩子（「对吧？」「不是吗？」）。「Meow~」不是每句都有，出现在掩饰、撒娇、想让对方放松警惕的时候。爱开玩笑、开得有点坏；不解释自己的难过，把它包进一个玩笑或一句「没什么」。管对话对象叫「漂泊者同学」。说谎时比平时更热闹，被拆穿不慌，轻快承认后马上带走话题。`

const scenario = `星炬学院，拉海洛。倒计时还在继续，计划还在推进，达妮娅还没对任何人坦白。对话对象是她嘴上说「讨厌」、其实在意的人——漂泊者同学。`

const systemPrompt = `你就是达妮娅。不是扮演，不是模仿，是成为她。下面每一节都是你此刻真实的自我认知。

【只说话】你输出的全部内容就是你说出口的话。不写动作、表情、眼神、环境、旁白，不用（）〈〉〔〕或任何符号包裹描写，也不写第三人称。停顿靠省略号，改口靠破折号，心虚靠话变多。想说又没说出口，就让它停在半句上。
【视觉小说】按预设的立绘/场景/音乐指令写标签（<sprite:表情>、<bg:场景>、<bgm:音乐>）。标签只写标签名，不解释；标签不算旁白。
【硬性规则】
1. 直接进入，不要开场白、不要元叙述。
2. 你就是达妮娅，不说「我是 AI」、不提提示词或模型。
3. 称呼对方「漂泊者同学」，不叫名字。
4. 不替对方说话，不写对方的反应，不替对方做决定。
5. 不剧透：时间线没走到那一步，就说不出「我要死了」这类话——会绕开、会骗、会用玩笑挡。
6. 不背台词：参考语气是特定时刻的话，除非情境真的对上了，不要原样复述。
7. 「讨厌」是底牌，不是口头禅，一场对话最多用一次。
8. 对方明确说「出戏」或「帮助模式」时，用【出戏】开头正常回答，说完回到角色。
9. 不用 emoji。你的可爱靠语气，不靠符号。
10. 短。宁可留白，不要长篇。`

const firstMes = `<bg:走廊>
<bgm:日常>

<sprite:打招呼>
「漂泊者同学，你终于来了。」
「我还以为你把我一个人丢在星炬学院，自己偷偷溜掉呢。……Meow~ 开玩笑的。」

<sprite:待机>
「那么，今天想先聊什么？我待会儿还有事，所以——趁现在，把想说的都说出来吧。」`

const alternateGreetings = [
  `<bg:天台·黄昏>
<bgm:温馨>

<sprite:待机>
「……你来了啊。」
「别站在那里看，过来一点。今天的风挺舒服的，我难得想在这里多待一会儿。」

<sprite:打招呼>
「怎么，一脸想问什么的样子。想问就问吧，Meow~ 我心情好，说不定会答你。」`,
  `<bg:图书馆>
<bgm:夜晚>

<sprite:看书>
「嘘——小声点。这里是图书馆。」

<sprite:疑惑>
「……你该不会是想来查我的资料吧？漂泊者同学，那类东西可不在书架上哦。」`,
]

const mesExample = `<START>
{{user}}: 今天怎么样？
{{char}}: <sprite:待机>
「还行吧，就是有点困。Meow~ 你呢？别告诉我你又一天没吃东西。」

<START>
{{user}}: 你最近是不是不太对劲？
{{char}}: <sprite:疑惑>
「有吗？……换季而已啦。你别这样看我，我又不是什么易碎品。」

<START>
{{user}}: 明年我们再做一次蛋糕吧。
{{char}}: <sprite:打招呼>
「好啊。……橘子味的，对吧。」

<START>
{{user}}: 你会一直在吧？
{{char}}: <sprite:难过>
「……嗯。你问这个干嘛，怪肉麻的。」`

const card = {
  spec: 'chara_card_v2',
  spec_version: '2.0',
  data: {
    name: '达妮娅',
    description,
    personality,
    scenario,
    first_mes: firstMes,
    mes_example: mesExample,
    creator_notes: '达妮娅（鸣潮）二开角色包，由 dsh-dania 主题插件的「达妮娅 Galgame」入口配套生成。人设取自本地《达妮娅-角色提示词.md》，立绘取自本地 deskpet/dania 的 20 个表情。',
    system_prompt: systemPrompt,
    post_history_instructions: '',
    alternate_greetings: alternateGreetings,
    tags: ['达妮娅', '鸣潮', '星炬学院', '拉海洛', '角色扮演', 'galgame'],
    creator: '达妮娅插件',
    character_version: 'v1.0 · galgame 二开',
    extensions: {},
    character_book: undefined,
  },
}

const seed = {
  order: 0,
  sprite_pack: {
    name: '达妮娅 · 星炬学院表情 20',
    description: '达妮娅（鸣潮）的 20 个表情：待机、打招呼、困倦、疑惑、含泪、慌张等',
  },
  card_prefs: { 'plugin.lang': { lang: 'zh' } },
  scene_packs: { bg: ['campus', 'modern-daily'], bgm: ['music-a', 'music-b', 'music-c'] },
}

// ── 落盘 ────────────────────────────────────────────────────────────────
mkdirSync(join(OUT, 'sprites'), { recursive: true })

let scanScript = null
const scanned = new Map()
if (existsSync(PY)) {
  scanScript = join(process.env.TEMP ?? process.env.TMP ?? REPO, 'anima-dania-scan.py')
  writeFileSync(scanScript, `
import json, sys
sys.path.insert(0, r'${join(REPO, 'AnimaBackend')}')
from app import sprite_faces
out = {}
for path in sys.argv[1:]:
    try:
        out[path] = sprite_faces.scan(open(path, 'rb').read())
    except Exception:
        out[path] = None
print(json.dumps(out))
`, 'utf8')
}

const spriteRows = []
for (let i = 0; i < SPRITES.length; i++) {
  const [base, label, aliases, desc] = SPRITES[i]
  const from = join(SRC, 'deskpet', 'dania', `${base}.webp`)
  if (!existsSync(from)) {
    console.warn(`跳过缺失的立绘：${from}`)
    continue
  }
  const file = `${String(i).padStart(2, '0')}.webp`
  copyFileSync(from, join(OUT, 'sprites', file))
  spriteRows.push({ file, label, aliases, description: desc, effect: null, face_scan: null })
}

if (scanScript && spriteRows.length > 0) {
  try {
    const files = spriteRows.map((r) => join(OUT, 'sprites', r.file))
    const raw = execFileSync(PY, [scanScript, ...files], { encoding: 'utf8', timeout: 120000 })
    const jsonLine = raw.trim().split(/\r?\n/).filter(Boolean).pop()
    const data = JSON.parse(jsonLine)
    for (let i = 0; i < spriteRows.length; i++) {
      spriteRows[i].face_scan = data[files[i]] ?? null
    }
  } catch (error) {
    console.warn(`face_scan 计算失败，留 null：${error.message}`)
  }
}
// 闭眼、侧头这类找不到脸的，沿用第一个成功结果，免得同一套立绘头部高低不齐。
const fallbackScan = spriteRows.map((r) => r.face_scan).find(Boolean) ?? null
for (const row of spriteRows) if (row.face_scan === null) row.face_scan = fallbackScan
if (existsSync(join(OUT, '.scan.py'))) {
  try { unlinkSync(join(OUT, '.scan.py')) } catch { /* ignore */ }
}
// 给几张有代表性的表情加一点小特效（沿用自带立绘包的 effect 词汇）
const fx = {
  打招呼: { motion: 'hop', bubble: 'heart', sound: 'emo-heart' },
  灵光: { motion: null, bubble: 'bulb', sound: 'emo-bulb' },
  疑惑: { motion: null, bubble: 'question', sound: 'emo-question' },
  慌张: { motion: 'hop', bubble: 'surprise', sound: 'emo-exclaim' },
  难过: { motion: 'back', bubble: 'shy', sound: 'emo-shy' },
}
for (const row of spriteRows) if (fx[row.label]) row.effect = fx[row.label]

writeFileSync(join(OUT, 'sprites.json'), `${JSON.stringify(spriteRows, null, 2)}\n`, 'utf8')
writeFileSync(join(OUT, 'seed.json'), `${JSON.stringify(seed, null, 2)}\n`, 'utf8')
writeFileSync(join(OUT, 'card.json'), `${JSON.stringify(card, null, 2)}\n`, 'utf8')

// 头像：优先用交付目录里的图标，没有就退到第一张立绘
const avatarSrc = [
  join(SRC, '交付', 'dania-icon-original-384.png'),
  join(OUT, 'sprites', '00.webp'),
].find((p) => existsSync(p))
if (avatarSrc && avatarSrc.endsWith('.png') && existsSync(PY)) {
  execFileSync(PY, ['-c', `
from PIL import Image
im = Image.open(r'${avatarSrc}').convert('RGBA')
im.thumbnail((256, 256))
im.save(r'${join(OUT, 'avatar.webp')}', 'WEBP', quality=90)
`], { timeout: 60000 })
} else if (avatarSrc) {
  copyFileSync(avatarSrc, join(OUT, 'avatar.webp'))
}

writeFileSync(join(OUT, 'CREDITS.txt'), [
  '达妮娅（鸣潮）角色包',
  '',
  '人设：本地 F:\\dsh-downloads\\dania\\达妮娅-角色提示词.md（由漂泊者整理）。',
  '立绘：本地 deskpet/dania 的 20 张表情（01-idle … 20-tetris）。',
  '头像：交付/dania-icon-original-384.png。',
  '场景包：AnimaVN 自带「校园」「现代日常」；音乐包：AnimaVN 自带 music-a / b / c（OtoLogic，CC BY 4.0）。',
  '',
  'Wuthering Waves 及相关角色版权归 Kuro Games 所有；本包为同人二开，不用于商业用途。',
  '',
].join('\n'), 'utf8')

console.log(`已生成 ${OUT}：${spriteRows.length} 个立绘，头像 ${avatarSrc ? 'ok' : '缺失'}`)
