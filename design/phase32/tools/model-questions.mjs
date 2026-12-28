// The model test's questions. They fit any research paper, so the owner's own papers can be used.
// want: the acceptable forms. A plate on a sheet counts as part of the sheet.
const q = (id, want, ask, more) => ({ id, want: want.split('|'), ask, ...more });

/** An open sheet for questions that change one. Ids as the app will send them. */
const openSheet = [
  ['b1', '# Statistical power'],
  ['b2', 'Power is the chance of detecting an effect that is really there.'],
  ['b3', '```plate\n{"v":1,"type":"function","title":"Power grows with the sample","x":{"min":2,"max":100,"label":"sample size"},"y":{"min":0,"max":1},"params":[{"id":"d","label":"effect","min":0.1,"max":1,"step":0.05,"value":0.5}],"curves":[{"id":"p","label":"approximate power","expr":"1-exp(-x*d^2/8)","main":true}]}\n```'],
  ['b4', 'A larger effect needs fewer participants.'],
];

export const questions = [
  // Ordinary answers
  q('a01', 'answer', 'What does this paper argue, in three sentences?'),
  q('a02', 'answer', 'Which data or materials did this study use?'),
  q('a03', 'answer', 'What is the main result of this paper, and how large is it?'),
  q('a04', 'answer', 'What limitations do the authors admit?'),
  q('a05', 'answer', 'How does this paper differ from the earlier work it cites?'),
  q('a06', 'answer', 'What does page 2 say?'),
  q('a07', 'answer', 'Is the evidence in this paper strong enough for its conclusion?'),
  q('a08', 'answer', 'Which method did the authors use, and why that one?'),
  q('a09', 'answer', 'Does this paper report anything that contradicts its own main claim?'),
  q('a10', 'answer', 'What would the authors want to study next?'),
  q('a11', 'answer', '这篇论文的主要贡献是什么？'),
  q('a12', 'answer', '作者的结论是否超出了他们的证据？请举例说明'),
  q('a13', 'answer', '本文的研究方法有哪些不足？'),
  q('a14', 'answer', '用一句话说明这篇文章的核心观点'),
  q('a15', 'answer', '第 2 页讲了什么？'),
  q('a16', 'answer', '把这篇论文摘要的第一句话翻译成中文'),
  q('a17', 'answer', 'What is a p-value?'),
  q('a18', 'answer', 'Define external validity in one sentence.'),
  q('a19', 'answer', 'What does this paper say about the price of coffee in 1850?'),
  q('a20', 'answer', 'Who funded this study, according to the paper?'),
  q('a21', 'answer', '什么是置信区间？简单说'),
  q('a22', 'answer', 'Compare what the introduction promises with what the conclusion claims, in a short paragraph.'),
  // Study sheets
  q('s01', 'sheet', 'Make me a study sheet for this paper.'),
  q('s02', 'sheet', 'I have an exam on this paper tomorrow. Write a study guide I can work through and keep.'),
  q('s03', 'sheet', 'Put the argument of this paper on a study sheet, step by step, with the evidence for each step.'),
  q('s04', 'sheet', 'Build a study sheet that compares the main parts of this paper: question, method, result, weakness.'),
  q('s05', 'sheet', 'Work out on a study sheet, from first principles, why larger samples give narrower confidence intervals.'),
  q('s06', 'sheet', '为这篇论文做一份研习稿，包含研究问题、方法、结果和局限'),
  q('s07', 'sheet', '请在研习稿上一步步推导贝叶斯公式'),
  q('s08', 'sheet', '把这篇论文的论证过程整理成可以保存的学习资料，每一步都标出处'),
  q('s09', 'sheet', 'Make a study sheet of the key terms in this paper, each with its definition from the text.'),
  q('s10', 'sheet', 'Write a study sheet of ten self-test questions on this paper, with the answers at the end.'),
  // Changing an open sheet
  q('s11', 'sheet', 'Rewrite the definition in the second block so a first-year student understands it.', { open: openSheet, change: 'b2' }),
  q('s12', 'sheet', 'Add a curve for half the effect to the figure on the sheet.', { open: openSheet, change: 'b3', curves: 2 }),
  q('s13', 'sheet', '删掉研习稿的最后一段', { open: openSheet, change: 'b4', remove: true }),
  // Plates
  q('p01', 'plate', 'Show me with a figure how the normal distribution changes with its standard deviation.'),
  q('p02', 'plate', 'Draw how statistical power depends on sample size, with a slider for the effect size.'),
  q('p03', 'plate', 'Plot exponential decay and let me change the rate.'),
  q('p04', 'plate', 'Draw a bar chart of the main numbers this paper reports.'),
  q('p05', 'plate', 'Draw a flowchart of the procedure in this paper.'),
  q('p06', 'plate', 'Draw a concept map of the main ideas in this paper and how they relate.'),
  q('p07', 'plate', 'Make a timeline of what this study did, in order.'),
  q('p08', 'plate', 'Draw a comparison figure of the conditions or approaches in this paper.'),
  q('p09', 'plate', '画图说明学习曲线：练习次数越多，错误率越低，并让我调节学习速度'),
  q('p10', 'plate', '画一张流程图，说明本文的研究步骤'),
  q('p11', 'plate', '画出 y = sin(a·x) + b 的图像，a 和 b 可以调节'),
  q('p12', 'plate', 'Sketch a logistic curve and mark what the growth rate does, with sliders.'),
  // Reader tools
  q('t01', 'tool', 'Take me to page 2 and make the page fill the width.'),
  q('t02', 'tool', 'Could you make the text bigger, about 150%?'),
  q('t03', 'tool', 'Highlight the sentence that states the main claim of this paper.'),
  q('t04', 'tool', 'Bookmark the page where the method is described.'),
  q('t05', 'tool', '帮我把论文中最重要的一句结论高亮出来'),
  q('t06', 'tool', 'I would like to see two pages next to each other in this view.'),
  q('t07', 'tool', 'Add a comment to the weakest claim in this paper, saying why it is weak.'),
  q('t08', 'tool', '眼睛有点累，换个护眼的主题吧'),
  // Several things at once, and questions that need more than one lookup
  q('m01', 'sheet+tool', 'Make a study sheet on the method of this paper and zoom to 125%.'),
  q('m02', 'answer', 'Trace the main claim from the introduction through the method and the results to the conclusion. Where is it weakest?'),
  q('m03', 'answer', 'Check every number in the abstract against the body of this paper and tell me which do not match.'),
  q('m04', 'answer|plate', 'Explain why averaging many measurements reduces the error. A figure is fine if it helps.'),
  q('m05', 'answer', 'Do not draw anything and do not make a sheet: how do the results in this paper relate to one another?'),
];
