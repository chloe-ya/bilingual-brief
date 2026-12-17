import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

const HEADINGS = {
  en: { summary: 'Summary', decisions: 'Decisions', blockers: 'Blockers', nextActions: 'Next Actions', post: 'Post as comment', toggle: '中文', empty: 'No items found yet.', loading: 'Loading brief…' },
  zh: { summary: '摘要', decisions: '已定事项', blockers: '卡点', nextActions: '下一步', post: '发为评论', toggle: 'English', empty: '暂无内容。', loading: '正在生成简报…' },
};

function Section({ title, items, empty }) {
  return (
    <Stack>
      <Heading size="small">{title}</Heading>
      {items && items.length > 0 ? (
        items.map((item, i) => <Text key={i}>• {item}</Text>)
      ) : (
        <Text>{empty}</Text>
      )}
    </Stack>
  );
}

const App = () => {
  const [brief, setBrief] = useState(null);
  const [lang, setLang] = useState('en');
  const [status, setStatus] = useState('');

  useEffect(() => {
    invoke('getBrief')
      .then((res) => {
        const b = res && res.brief ? res.brief : res;
        setBrief(b);
        if (b && b.lang === 'zh') setLang('zh');
      })
      .catch(() => setStatus('Failed to load brief.'));
  }, []);

  const h = HEADINGS[lang];
  if (!brief) {
    return (
      <Stack>
        <Text>{status || h.loading}</Text>
      </Stack>
    );
  }

  const onPost = async () => {
    setStatus('');
    try {
      const res = await invoke('postBrief', { brief, lang });
      setStatus(res && res.posted ? 'Posted.' : 'Formatted — posting needs a deployed app.');
    } catch (_) {
      setStatus('Failed to post.');
    }
  };

  return (
    <Stack>
      <Button onClick={() => setLang(lang === 'en' ? 'zh' : 'en')}>{h.toggle}</Button>
      <Section title={h.summary} items={brief.summary ? [brief.summary] : []} empty={h.empty} />
      <Section title={h.decisions} items={brief.decisions} empty={h.empty} />
      <Section title={h.blockers} items={brief.blockers} empty={h.empty} />
      <Section title={h.nextActions} items={brief.nextActions} empty={h.empty} />
      <Button appearance="primary" onClick={onPost}>{h.post}</Button>
      {status ? <Text>{status}</Text> : null}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
