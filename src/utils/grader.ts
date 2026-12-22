import {
  ItemGradeResult,
  LlmConfig,
  Stage1Answers,
  VocabWord,
  WordGradeResult,
} from '../types/vocab';

const SEMANTIC_CLUSTERS: string[][] = [
  ['放弃', '舍弃', '丢弃', '弃用', '抛弃', '遗弃', '离弃', '摒弃'],
  ['放纵', '沉溺', '纵情', '放任', '无拘无束', '狂热', '沉迷'],
  ['散发', '流露', '发出', '辐射', '发散', '伸展', '发射', '传播', '广播', '释放'],
  ['容光焕发', '灿烂', '光芒四射', '明亮', '耀眼', '辐射'],
  ['根本', '彻底', '激进', '基本', '完全'],
  ['抽象', '深奥', '理论', '不具体'],
  ['摘要', '梗概', '总结', '概括', '提要', '大意'],
  ['提取', '抽取', '摘录', '提炼', '取出'],
  ['容纳', '装下', '容得下', '盛放'],
  ['住处', '住宿', '膳宿', '寄宿', '落脚', '食宿'],
  ['适应', '顺应', '调整', '调解', '习惯'],
  ['迁就', '迎合', '顺从', '照顾'],
  ['积累', '积聚', '堆积', '聚集', '收集', '累积', '累计', '增加'],
  ['承认', '认可', '公认', '认出', '接受'],
  ['收到', '收件', '回执', '确认收到', '告知收到'],
  ['感谢', '致谢', '感激', '谢意'],
  ['获得', '取得', '得到', '拿到', '获取', '习得', '学到', '养成', '收购', '达到'],
  ['改编', '改写', '修改', '改动'],
  ['足够', '充分', '充足', '够用', '满足'],
  ['胜任', '有能力', '合乎需要', '称职'],
  ['不足', '不够', '不充分', '缺乏'],
  ['提倡', '拥护', '主张', '支持', '倡导', '捍卫', '促进', '推动'],
  ['富裕', '富足', '富有', '有钱', '繁荣', '宽裕'],
  ['加重', '恶化', '加剧', '更严重', '变糟'],
  ['激怒', '惹恼', '恼怒', '生气', '烦躁'],
  ['分配', '拨出', '划拨', '分发', '指派', '拨款', '配给', '分派'],
  ['欣赏', '珍视', '珍惜', '赞赏'],
  ['理解', '意识到', '明白', '体会'],
  ['模棱两可', '含糊', '模糊', '不清', '晦涩', '歧义'],
];

/** Strip domain tags like [物] and parenthetical notes like (光、辐射等) */
function stripAnnotations(text: string): string {
  return text
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/\.{2,}|…+/g, ' ')
    .trim();
}

function normalizeText(text: string): string {
  return stripAnnotations(text)
    .toLowerCase()
    .replace(/[【】《》“”"'’‘·\.。，,、；;:：！？!?~\-—_]/g, ' ')
    .replace(/(的|地|得|了|着|过|使|让|把|向|给|于|对|被|为|去|来|做|进行|表示|某人|某事|某物)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitTokens(text: string): string[] {
  return stripAnnotations(text)
    .split(/[；;,，、/|\n\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function getBigrams(str: string): Set<string> {
  const clean = str.replace(/\s+/g, '');
  const set = new Set<string>();
  if (clean.length <= 1) {
    if (clean) set.add(clean);
    return set;
  }
  for (let i = 0; i < clean.length - 1; i++) {
    set.add(clean.slice(i, i + 2));
  }
  return set;
}

function sameSemanticCluster(a: string, b: string): boolean {
  for (const cluster of SEMANTIC_CLUSTERS) {
    const aHit = cluster.some((kw) => a.includes(kw) || kw.includes(a));
    const bHit = cluster.some((kw) => b.includes(kw) || kw.includes(b));
    if (aHit && bHit) return true;
  }
  return false;
}

function isPhraseSemanticallyMatched(userToken: string, targetDef: string): boolean {
  const u = normalizeText(userToken);
  const t = normalizeText(targetDef);
  if (!u || !t) return false;

  if (u.includes(t) || t.includes(u)) return true;

  const subTargets = splitTokens(targetDef).map(normalizeText).filter(Boolean);
  for (const st of subTargets) {
    if (!st) continue;
    if (u.includes(st) || st.includes(u)) return true;
    if (sameSemanticCluster(u, st)) return true;

    const uChars = new Set(u.replace(/\s+/g, '').split(''));
    const tChars = new Set(st.replace(/\s+/g, '').split(''));
    let common = 0;
    tChars.forEach((c) => {
      if (uChars.has(c)) common++;
    });
    const minLen = Math.max(Math.min(uChars.size, tChars.size), 1);
    const overlapRatio = common / minLen;
    // Relaxed character overlap: 1 shared char for 1-2 char core meanings, or >=50% overlap
    if ((minLen <= 2 && common >= 1 && overlapRatio >= 0.5) || (overlapRatio >= 0.5 && common >= 2)) {
      return true;
    }

    const uBi = getBigrams(u);
    const tBi = getBigrams(st);
    let biCommon = 0;
    tBi.forEach((b) => {
      if (uBi.has(b)) biCommon++;
    });
    const dice = (2 * biCommon) / Math.max(uBi.size + tBi.size, 1);
    if (dice >= 0.4) return true;
  }

  return sameSemanticCluster(u, t);
}

function gradeMeaningGroupLocal(
  pos: string,
  definitions: string[],
  userInput: string,
  key: string
): ItemGradeResult {
  const expected = definitions.join('；');
  const trimmed = userInput.trim();

  if (!trimmed) {
    return {
      key,
      label: `${pos} 释义`,
      userInput,
      expected,
      isCorrect: false,
      feedback: '未填写该词性的释义',
      missingParts: definitions,
    };
  }

  const userTokens = splitTokens(trimmed);
  const missing: string[] = [];

  for (const def of definitions) {
    const cleanDef = stripAnnotations(def);
    if (!cleanDef) continue;
    const matched =
      isPhraseSemanticallyMatched(trimmed, cleanDef) ||
      userTokens.some((tok) => isPhraseSemanticallyMatched(tok, cleanDef));
    if (!matched) {
      missing.push(def);
    }
  }

  const isCorrect = missing.length === 0;
  return {
    key,
    label: `${pos} 释义`,
    userInput,
    expected,
    isCorrect,
    feedback: isCorrect ? '语义覆盖完整' : `漏答或偏差：${missing.join('；')}`,
    missingParts: missing,
  };
}

function gradeSingleItemLocal(
  key: string,
  label: string,
  expected: string,
  userInput: string
): ItemGradeResult {
  const trimmed = userInput.trim();
  if (!trimmed) {
    return {
      key,
      label,
      userInput,
      expected,
      isCorrect: false,
      feedback: '未填写释义',
    };
  }

  const expectedParts = stripAnnotations(expected)
    .split(/[；;,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const userTokens = splitTokens(trimmed);

  // Matching any core meaning of a derivative/synonym/phrase passes cleanly
  const matchedAny = expectedParts.some(
    (part) =>
      isPhraseSemanticallyMatched(trimmed, part) ||
      userTokens.some((tok) => isPhraseSemanticallyMatched(tok, part))
  );

  return {
    key,
    label,
    userInput,
    expected,
    isCorrect: matchedAny,
    feedback: matchedAny ? '语义匹配正确' : '释义不准确或偏差较大',
  };
}

export function gradeWordLocally(
  word: VocabWord,
  answers: Stage1Answers,
  skipKeys: Set<string> = new Set()
): WordGradeResult {
  const meaningResults = word.meanings
    .map((m, idx) => ({ m, idx, key: `m-${idx}` }))
    .filter(({ key }) => !skipKeys.has(key))
    .map(({ m, idx, key }) =>
      gradeMeaningGroupLocal(m.pos, m.definitions, answers.meanings[String(idx)] || '', key)
    );

  const derivativeResults = word.derivatives
    .map((d, idx) => ({ d, idx, key: `d-${idx}` }))
    .filter(({ key }) => !skipKeys.has(key))
    .map(({ d, idx, key }) =>
      gradeSingleItemLocal(
        key,
        `${d.word}${d.pos ? ` (${d.pos})` : ''}`,
        d.meaning,
        answers.derivatives[String(idx)] || ''
      )
    );

  const synonymResults = word.synonyms
    .map((s, idx) => ({ s, idx, key: `s-${idx}` }))
    .filter(({ key }) => !skipKeys.has(key))
    .map(({ s, idx, key }) =>
      gradeSingleItemLocal(key, s.word, s.meaning, answers.synonyms[String(idx)] || '')
    );

  const phraseResults = word.phrases
    .map((p, idx) => ({ p, idx, key: `p-${idx}` }))
    .filter(({ key }) => !skipKeys.has(key))
    .map(({ p, idx, key }) =>
      gradeSingleItemLocal(key, p.phrase, p.meaning, answers.phrases[String(idx)] || '')
    );

  const allItems = [
    ...meaningResults,
    ...derivativeResults,
    ...synonymResults,
    ...phraseResults,
  ];
  const totalCount = allItems.length;
  const correctCount = allItems.filter((i) => i.isCorrect).length;
  const errorRate = totalCount > 0 ? (totalCount - correctCount) / totalCount : 0;

  return {
    wordId: word.id,
    allCorrect: correctCount === totalCount,
    correctCount,
    totalCount,
    errorRate,
    usedLlm: false,
    meaningResults,
    derivativeResults,
    synonymResults,
    phraseResults,
  };
}

/**
 * Semantic grading using an OpenAI-compatible LLM endpoint.
 * Only grades active (unpassed) items to save tokens & latency.
 */
export async function gradeWord(
  word: VocabWord,
  answers: Stage1Answers,
  llmConfig: LlmConfig,
  skipKeys: Set<string> = new Set()
): Promise<WordGradeResult> {
  if (!llmConfig.enabled || !llmConfig.apiKey.trim() || !llmConfig.baseUrl.trim()) {
    return gradeWordLocally(word, answers, skipKeys);
  }

  try {
    const itemsToGrade = [
      ...word.meanings
        .map((m, idx) => ({
          key: `m-${idx}`,
          type: 'meaning',
          label: `${m.pos} 释义`,
          expected: m.definitions.join('；'),
          userInput: (answers.meanings[String(idx)] || '').trim(),
          requireAllMeanings: true,
        }))
        .filter((i) => !skipKeys.has(i.key)),
      ...word.derivatives
        .map((d, idx) => ({
          key: `d-${idx}`,
          type: 'derivative',
          label: `${d.word}${d.pos ? ` (${d.pos})` : ''}`,
          expected: d.meaning,
          userInput: (answers.derivatives[String(idx)] || '').trim(),
          requireAllMeanings: false,
        }))
        .filter((i) => !skipKeys.has(i.key)),
      ...word.synonyms
        .map((s, idx) => ({
          key: `s-${idx}`,
          type: 'synonym',
          label: s.word,
          expected: s.meaning,
          userInput: (answers.synonyms[String(idx)] || '').trim(),
          requireAllMeanings: false,
        }))
        .filter((i) => !skipKeys.has(i.key)),
      ...word.phrases
        .map((p, idx) => ({
          key: `p-${idx}`,
          type: 'phrase',
          label: p.phrase,
          expected: p.meaning,
          userInput: (answers.phrases[String(idx)] || '').trim(),
          requireAllMeanings: false,
        }))
        .filter((i) => !skipKeys.has(i.key)),
    ];

    if (itemsToGrade.length === 0) {
      return gradeWordLocally(word, answers, skipKeys);
    }

    const systemPrompt = `你是友好且专业的考研英语词汇语义判分助手。用户正在默写单词 "${word.word}" 的释义。
判分原则（考研友好、宽容表达差异）：
1. 不抠字眼！只要用户表达的核心中文含义与标准释义意思相近/语义等价，就判 true。
2. 忽略标准释义中的学科标签（如 [物]、[化]）和括号补充说明（如 (光、辐射等)），用户不写这些也完全算对。
3. 对于主词性释义（requireAllMeanings: true），若标准释义用分号隔开多个截然不同的核心义项，需基本覆盖这些核心义项；若同义近义并列（如"散发，流露"），写出其中一个即算覆盖。
4. 对于派生词/同义词/词组（requireAllMeanings: false），只要答出其核心含义之一即判 true。
5. 未填写（空字符串）一律判 false。
6. 只返回严格 JSON，不要包含 Markdown 代码块：
{"results":[{"key":"m-0","isCorrect":true,"feedback":"简短中文反馈"}]}`;

    const endpoint = `${llmConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${llmConfig.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: llmConfig.model || 'gpt-4o-mini',
        temperature: 0.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: JSON.stringify(itemsToGrade) },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM HTTP ${response.status}`);
    }

    const data = await response.json();
    const rawContent: string = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Invalid LLM JSON');

    const parsed = JSON.parse(jsonMatch[0]) as {
      results: Array<{ key: string; isCorrect: boolean; feedback?: string }>;
    };

    const resultMap = new Map(parsed.results.map((r) => [r.key, r]));

    const mapResults = (items: typeof itemsToGrade, type: string): ItemGradeResult[] =>
      items
        .filter((i) => i.type === type)
        .map((i) => {
          const r = resultMap.get(i.key);
          const isCorrect = i.userInput ? Boolean(r?.isCorrect) : false;
          return {
            key: i.key,
            label: i.label,
            userInput: i.userInput,
            expected: i.expected,
            isCorrect,
            feedback: r?.feedback || (isCorrect ? 'AI 语义判定通过' : 'AI 判定未覆盖核心含义'),
          };
        });

    const meaningResults = mapResults(itemsToGrade, 'meaning');
    const derivativeResults = mapResults(itemsToGrade, 'derivative');
    const synonymResults = mapResults(itemsToGrade, 'synonym');
    const phraseResults = mapResults(itemsToGrade, 'phrase');

    const allItems = [
      ...meaningResults,
      ...derivativeResults,
      ...synonymResults,
      ...phraseResults,
    ];
    const totalCount = allItems.length;
    const correctCount = allItems.filter((i) => i.isCorrect).length;
    const errorRate = totalCount > 0 ? (totalCount - correctCount) / totalCount : 0;

    return {
      wordId: word.id,
      allCorrect: correctCount === totalCount,
      correctCount,
      totalCount,
      errorRate,
      usedLlm: true,
      meaningResults,
      derivativeResults,
      synonymResults,
      phraseResults,
    };
  } catch {
    return gradeWordLocally(word, answers, skipKeys);
  }
}
