import { useState } from 'react';
import { debugApi } from '../../../lib/api';
import { PaperButton } from '../../../vn/ui/PaperButton';
import { useDrawerSkin } from '../skinContext';
import { errText } from '../../pluginRunner';
import type { VoiceLang, VoiceRow } from './ttsServiceModel';

type Catalog = Awaited<ReturnType<typeof debugApi.breezeCatalog>>;

export function BreezeCatalog({ id, rows, onAdd, disabled }: {
  id: string;
  disabled?: boolean;
  rows: VoiceRow[];
  onAdd: (row: VoiceRow) => void;
}) {
  const { game } = useDrawerSkin();
  const buttonClass = game ? undefined : 'btn small';
  const [source, setSource] = useState<'personal' | 'default' | 'all'>('personal');
  const [lang, setLang] = useState<VoiceLang>('zh');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<Catalog>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = result?.voices[index];
  const added = selected && rows.some((r) => r.name.trim() === selected.id);

  async function search(n: number) {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      setResult(await debugApi.breezeCatalog(id, query.trim(), lang, n, source));
      setPage(n);
      setIndex(0);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Breeze Blue 音色库" style={{ display: 'grid', gap: 8, marginBlock: 12, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <select className="select" style={{ width: 'auto' }} aria-label="音色来源" disabled={busy} value={source}
          onChange={(e) => { setSource(e.target.value as typeof source); setResult(undefined); setError(''); }}>
          <option value="personal">我的音色</option>
          <option value="default">官方音色</option>
          <option value="all">全部音色</option>
        </select>
        <select className="select" style={{ width: 'auto' }} aria-label="音色语言" disabled={busy} value={lang}
          onChange={(e) => { setLang(e.target.value as VoiceLang); setResult(undefined); setError(''); }}>
          <option value="zh">中文</option><option value="ja">日语</option>
        </select>
        <input className="text-input" style={{ flex: '1 1 140px', minWidth: 0 }} placeholder="留空查看列表"
          disabled={busy} value={query} onChange={(e) => { setQuery(e.target.value); setResult(undefined); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              void search(1);
            }
          }} />
        <PaperButton sm className={buttonClass} disabled={busy} onClick={() => void search(1)}>{busy ? '读取中…' : '搜索音色'}</PaperButton>
      </div>
      {error && <span role="alert">{error}</span>}
      {result && !selected && <span>没有匹配的音色，请检查音色来源、语言或关键词。</span>}
      {selected && (
        <>
          <select className="select" aria-label="搜索结果" style={{ minWidth: 0, width: '100%' }}
            value={index} onChange={(e) => setIndex(Number(e.target.value))}>
            {result.voices.map((v, i) => <option key={v.id} value={i}>{v.name}</option>)}
          </select>
          {selected.description && <span className="vn-cn-dim" style={{ overflowWrap: 'anywhere' }}>{selected.description}</span>}
          {selected.preview
            ? <audio key={selected.id} style={{ width: '100%', height: 36 }} controls preload="none" src={selected.preview} />
            : <span className="vn-cn-dim">此音色暂无示例音频</span>}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <PaperButton sm className={buttonClass} disabled={page === 1} onClick={() => void search(page - 1)}>上一页</PaperButton>
            <span>第 {page} 页</span>
            <PaperButton sm className={buttonClass} disabled={!result.more} onClick={() => void search(page + 1)}>下一页</PaperButton>
            <PaperButton sm className={buttonClass} disabled={disabled || added} onClick={() => onAdd({ id: null, name: selected.id, label: selected.name, lang })}>
              {added ? '已添加' : '添加此音色'}
            </PaperButton>
          </div>
        </>
      )}
    </section>
  );
}
