'use strict';

/** Realistic bilingual (EN + ZH mixed) sample issue thread for demo/tests. */
const SAMPLE_ISSUE = {
  key: 'DEMO-42',
  summary: 'Checkout page translation for CN launch / 结账页中文上线',
  description:
    'We need to ship the checkout page in Simplified Chinese before the CN launch. ' +
    'The payment section must keep the original English legal terms. ' +
    '目标是下周上线中文结账页，法务条款保留英文原文。',
  comments: [
    {
      author: 'Li Wei',
      body: 'We decided to use the glossary from the translation vendor for all payment terms. 术语表已经确认，采用供应商版本。',
    },
    {
      author: 'Sarah',
      body: 'Agreed — the team confirmed the launch date stays next Friday. 大家同意下周五上线不变。',
    },
    {
      author: 'Li Wei',
      body: 'We are blocked waiting on legal to approve the refund wording. 现在卡在法务确认退款文案，无法推进。',
    },
    {
      author: 'Sarah',
      body: 'TODO: Chloe to draft the ZH checkout strings by Wednesday. 下一步由 Chloe 负责周三前出中文文案初稿。',
    },
    {
      author: 'PM',
      body: 'Next step: QA will test the bilingual flow once strings land. 跟进：文案到位后 QA 做双语流程测试。',
    },
  ],
};

module.exports = { SAMPLE_ISSUE };
