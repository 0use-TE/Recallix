import {
  ItemGradeResult,
  LlmConfig,
  Stage1Answers,
  VocabWord,
  WordGradeResult,
} from '../types/vocab';

/**
 * Common Chinese semantic equivalence clusters for local fallback grading
 * so users can express the same meaning in different words without an API key.
 */
const SEMANTIC_CLUSTERS: string[][] = [
  ['放弃', '舍弃', '丢弃', '弃用', '抛弃', '遗弃', '离弃', '摒弃', '甩掉'],
  ['放纵', '沉溺', '纵情', '放任', '无拘无束', '狂热', '沉迷'],
  ['抽象', '深奥', '理论', '不具体', '概念化'],
  ['摘要', '梗概', '总结', '概括', '提要', '大意'],
  ['提取', '抽取', '摘录', '提炼', '取出'],
  ['容纳', '装下', '容得下', '盛放'],
  ['住处', '住宿', '膳宿', '寄宿', '落脚', '食宿'],
  ['适应', '顺应', '调整', '调解', '习惯'],
  ['迁就', '迎合', '顺从', '照顾'],
  ['积累', '积聚', '堆积', '聚集', '收集', '累积', '累计', '逐渐增加', '增加'],
  ['承认', '认可', '公认', '认出', '接受'],
  ['收到', '收件', '回执', '确认收到', '告知收到'],
  ['感谢', '致谢', '感激', '谢意'],
  ['获得', '取得', '得到', '拿到', '获取', '习得', '学到', '养成', '收购', '达到'],
  ['后天', '习得', '学来'],
  ['改编', '改写', '修改', '改动'],
  ['足够', '充分', '充足', '够用', '满足'],
  ['胜任', '有能力', '合乎需要', '称职'],
  ['不足', '不够', '不充分', '缺乏'],
  ['提倡', '拥护', '主张', '支持', '倡导', '捍卫', '促进', '推动'],
  ['律师', '辩护', '辩护人'],
  ['反调', '唱反调', '故意反对'],
  ['富裕', '富足', '富有', '有钱', '繁荣', '宽裕'],
  ['加重', '恶化', '加剧', '更严重', '变糟'],
  ['激怒', '惹恼', '恼怒', '生气', '烦躁'],
  ['分配', '拨出', '划拨', '分发', '指派', '拨款', '配给', '分派'],
  ['欣赏', '珍视', '珍惜', '赞赏'],
  ['理解', '意识到', '明白', '体会'],
  ['增值', '升值', '涨价'],
  ['模棱两可', '含糊', '模糊', '不清', '晦涩', '歧义'],
];

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[（）()【】[\]《》“”"'’‘·…\.。，,、；;:：！？!?~\-—_]/g, ' ')
    .replace(/(的|地|得|了|着|过|使|让|把|向|给|于|对|被|为|去|来|做|进行|表示)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitTokens(text: string): string[] {
  return text
    .split(/[；;,，、/|\n]+/)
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

  // Direct substring match
  if (u.includes(t) || t.includes(u)) return true;

  // Split target sub-synonyms (e.g. "抛弃，遗弃")
  const subTargets = splitTokens(targetDef).map(normalizeText).filter(Boolean);
  for (const st of subTargets) {
    if (!st) continue;
    if (u.includes(st) || st.includes(u)) return true;
    if (sameSemanticCluster(u, st)) return true;

    // Character overlap check for short Chinese meanings (2-4 chars)
    const uChars = new Set(u.replace(/\s+/g, '').split(''));
    const tChars = new Set(st.replace(/\s+/g, '').split(''));
    let common = 0;
    tChars.forEach((c) => {
      if (uChars.has(c)) common++;
    });
    const overlapRatio = common / Math.max(Math.min(uChars.size, tChars.size), 1);
    if (overlapRatio >= 0.6 && common >= 2) return true;

    // Bigram Dice similarity
    const uBi = getBigrams(u);
    const tBi = getBigrams(st);
    let biCommon = 0;
    tBi.forEach((b) => {
      if (uBi.has(b)) biCommon++;
    });
    const dice = (2 * biCommon) / Math.max(uBi.size + tBi.size, 1);
    if (dice >= 0.45) return true;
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
    const matched =
      isPhraseSemanticallyMatched(trimmed, def) ||
      userTokens.some((tok) => isPhraseSemanticallyMatched(tok, def));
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
    feedback: isCorrect
      ? '语义覆盖完整'
      : `漏答或偏差：${missing.join('；')}`,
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

  // For derivatives/synonyms/phrases with multiple semicolon-separated parts,
  // check if user got the main meaning(s) — require at least 1 core meaning match,
  // or all if separated by semicolon and <= 2 distinct parts.
  const expectedParts = expected.split(/[；;]/).map((s) => s.trim()).filter(Boolean);
  const userTokens = splitTokens(trimmed);

  const matchedCount = expectedParts.filter(
    (part) =>
      isPhraseSemanticallyMatched(trimmed, part) ||
      userTokens.some((tok) => isPhraseSemanticallyMatched(tok, part))
  ).length;

  const isCorrect = matchedCount >= 1 && (expectedParts.length <= 1 || matchedCount >= Math.ceil(expectedParts.length * 0.5));

  return {
    key,
    label,
    userInput,
    expected,
    isCorrect,
    feedback: isCorrect ? '语义匹配正确' : '释义不准确或遗漏关键义项',
  };
}

export function gradeWordLocally(word: VocabWord, answers: Stage1Answers): WordGradeResult {
  const meaningResults = word.meanings.map((m, idx) =>
    gradeMeaningGroupLocal(m.pos, m.definitions, answers.meanings[String(idx)] || '', `m-${idx}`)
  );

  const derivativeResults = word.derivatives.map((d, idx) =>
    gradeSingleItemLocal(
      `d-${idx}`,
      `${d.word}${d.pos ? ` (${d.pos})` : ''}`,
      d.meaning,
      answers.derivatives[String(idx)] || ''
    )
  );

  const synonymResults = word.synonyms.map((s, idx) =>
    gradeSingleItemLocal(
      `s-${idx}`,
      s.word,
      s.meaning,
      answers.synonyms[String(idx)] || ''
    )
  );

  const phraseResults = word.phrases.map((p, idx) =>
    gradeSingleItemLocal(
      `p-${idx}`,
      p.phrase,
      p.meaning,
      answers.phrases[String(idx)] || ''
    )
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
 * Falls back gracefully to local grader if disabled or if network/API fails.
 */
export async function gradeWord(
  word: VocabWord,
  answers: Stage1Answers,
  llmConfig: LlmConfig
): Promise<WordGradeResult> {
  if (!llmConfig.enabled || !llmConfig.apiKey.trim() || !llmConfig.baseUrl.trim()) {
    return gradeWordLocally(word, answers);
  }

  try {
    const itemsToGrade = [
      ...word.meanings.map((m, idx) => ({
        key: `m-${idx}`,
        type: 'meaning',
        label: `${m.pos} 释义`,
        expected: m.definitions.join('；'),
        userInput: (answers.meanings[String(idx)] || '').trim(),
        requireAllMeanings: true,
      })),
      ...word.derivatives.map((d, idx) => ({
        key: `d-${idx}`,
        type: 'derivative',
        label: `${d.word}${d.pos ? ` (${d.pos})` : ''}`,
        expected: d.meaning,
        userInput: (answers.derivatives[String(idx)] || '').trim(),
        requireAllMeanings: false,
      })),
      ...word.synonyms.map((s, idx) => ({
        key: `s-${idx}`,
        type: 'synonym',
        label: s.word,
        expected: s.meaning,
        userInput: (answers.synonyms[String(idx)] || '').trim(),
        requireAllMeanings: false,
      })),
      ...word.phrases.map((p, idx) => ({
        key: `p-${idx}`,
        type: 'phrase',
        label: p.phrase,
        expected: p.meaning,
        userInput: (answers.phrases[String(idx)] || '').trim(),
        requireAllMeanings: false,
      })),
    ];

    const systemPrompt = `你是考研英语词汇语义判分助手。用户正在默写单词 "${word.word}" 的全量释义。
判分规则：
1. 不要求字面完全一致，只要表达的核心中文含义与标准释义语义等价即判为正确（isCorrect: true）。
2. 对于 requireAllMeanings 为 true 的主词性释义，用户必须覆盖该词性下的全部不同核心义项（同义词并列如"抛弃，遗弃"算同一个核心义项，只需写出其一；分号隔开的不同义项则都需覆盖），遗漏任意核心义项则判 false 并在 feedback 中指出漏了什么。
3. 未填写（空字符串）一律判 false。
4. 只返回严格 JSON，不要包含 Markdown 代码块，格式：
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

    const mapResults = (
      items: typeof itemsToGrade,
      type: string
    ): ItemGradeResult[] =>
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
    // Fallback to local grader seamlessly
    return gradeWordLocally(word, answers);
  }
}
