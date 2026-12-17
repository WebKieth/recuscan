import { useEffect, useMemo, useState } from "react";
import { api, ExportSettings, PidInfo } from "../api";
import { ChartConfig, CHART_STORAGE, FUEL_PID, loadCharts, monitoringKeys, PRESETS } from "../charts";
import { CHART_COLORS, LiveChart } from "./LiveChart";
import { Drawer } from "./Drawer";

const DEFAULTS = ["rpm", "speed", "stft1", "maf"];

const FORMATS: { id: string; label: string }[] = [
  { id: "csv", label: "CSV" },
  { id: "json", label: "JSON" },
  { id: "xls", label: "XLS (Excel)" },
];

export function Dashboard({ connected }: { connected: boolean }) {
  const [pids, setPids] = useState<PidInfo[]>([]);
  const [selected, setSelected] = useState<string[]>(DEFAULTS);
  const [charts, setCharts] = useState<ChartConfig[]>(() => loadCharts());
  const [draft, setDraft] = useState<ChartConfig | null>(null);
  const [running, setRunning] = useState(false);
  const [recording, setRecording] = useState(false);
  const [drawer, setDrawer] = useState<"help" | "settings" | null>(null);
  const [logInfo, setLogInfo] = useState<string | null>(null);
  const [exportSettings, setExportSettings] = useState<ExportSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!connected) { setPids([]); setRunning(false); return; }
    let active = true;
    api.availablePids().then((result) => { if (active) setPids(result); })
      .catch((e) => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [connected]);

  useEffect(() => {
    try { localStorage.setItem(CHART_STORAGE, JSON.stringify(charts)); }
    catch { setError("Не удалось сохранить графики в локальное хранилище."); }
  }, [charts]);

  useEffect(() => {
    api.getExportSettings().then(setExportSettings).catch(() => {});
  }, []);

  const available = useMemo(() => pids.some((p) => p.key === "maf") ? [...pids, FUEL_PID] : pids, [pids]);
  const meta = useMemo(() => Object.fromEntries(available.map((p) => [p.key, p])), [available]);
  const keys = useMemo(() => monitoringKeys([
    ...selected, ...charts.flatMap((c) => c.keys),
  ], pids), [selected, charts, pids]);
  const singles = useMemo(() => selected.filter((k) => meta[k]).map((k) => [meta[k]]), [selected, meta]);
  const combined = useMemo(() => charts.map((c) => ({
    ...c, series: c.keys.filter((k) => meta[k]).map((k) => meta[k]),
  })), [charts, meta]);

  function toggle(key: string) {
    setSelected((s) => s.includes(key) ? s.filter((k) => k !== key) : [...s, key]);
  }

  async function start() {
    setBusy(true); setError(null);
    try { await api.startMonitoring(keys); setRunning(true); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function stop() {
    setBusy(true);
    try {
      await api.stopMonitoring();
      setRunning(false);
      if (recording) {
        const summary = await api.stopLogging();
        setRecording(false);
        setLogInfo(summary ? `Лог сохранён (${summary.rows} строк): ${summary.path}` : null);
      }
    }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function toggleRecording() {
    setBusy(true);
    setError(null);
    try {
      if (!recording) {
        const name = await api.startLogging(keys);
        setRecording(true);
        setLogInfo(`Запись: ${name} → ${exportSettings?.dir_label ?? "…"}`);
      } else {
        const summary = await api.stopLogging();
        setRecording(false);
        setLogInfo(summary ? `Лог сохранён (${summary.rows} строк): ${summary.path}` : null);
      }
    }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }

  async function setFormat(format: string) {
    try { setExportSettings(await api.setExportFormat(format)); }
    catch (e) { setError(String(e)); }
  }

  async function pickDir() {
    try {
      const next = await api.pickExportDir();
      if (next) setExportSettings(next);
    }
    catch (e) { setError(String(e)); }
  }

  async function resetDir() {
    try { setExportSettings(await api.resetExportDir()); }
    catch (e) { setError(String(e)); }
  }

  function create(title = "Сводный график", presetKeys: string[] = []) {
    setDraft({ id: crypto.randomUUID(), title, keys: presetKeys });
    setDrawer("settings");
  }

  function save() {
    if (!draft || !draft.title.trim() || !draft.keys.length) return;
    const config = { ...draft, title: draft.title.trim() };
    setCharts((prev) => prev.some((c) => c.id === config.id)
      ? prev.map((c) => c.id === config.id ? config : c) : [...prev, config]);
    setDraft(null);
  }

  if (!connected) return <p className="hint">Сначала подключитесь к адаптеру на вкладке «Подключение».</p>;

  return (
    <section className="monitoring">
      <div className="monitoring-controls">
        <div className="monitoring-heading">
          <div className="monitoring-title"><h1>Мониторинг</h1>
            <span className={`live-badge${running ? " is-live" : ""}`}>
              <span />{running ? "В эфире" : "Остановлен"}
            </span>
          </div>
          <div className="monitoring-tools">
            <button className="icon-button info-button" aria-label="Как пользоваться мониторингом" onClick={() => setDrawer("help")}>i</button>
            <button className="icon-button" aria-label="Настройки мониторинга" onClick={() => setDrawer("settings")}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="3" fill="var(--bg)" /><circle cx="15" cy="17" r="3" fill="var(--bg)" />
              </svg>
            </button>
          </div>
        </div>
        <div className="monitoring-toolbar">
          {running ? <button className="monitor-stop" disabled={busy} onClick={stop}>Ⅱ Остановить</button> :
            <button className="primary" onClick={start} disabled={busy || !keys.length}>▶ Начать</button>}
          <button className={recording ? "record-button is-recording" : "record-button"} disabled={!running || busy} onClick={toggleRecording}>
            <span className="record-dot" />{recording ? "Стоп запись" : "Запись лога"}
          </button>
          <span className="monitoring-meta">{keys.length} PID <span>·</span> 60 с</span>
        </div>
        <details className="monitoring-parameters">
          <summary><span>Параметры мониторинга</span><span className="badge">{selected.filter((k) => meta[k]).length}</span><span className="disclosure-arrow">⌄</span></summary>
        <div className="pid-picker">
          {available.map((p) => (
            <label key={p.key} className={selected.includes(p.key) ? "chip on" : "chip"}>
              <input type="checkbox" disabled={running || busy} checked={selected.includes(p.key)} onChange={() => toggle(p.key)} />
              {p.name}
            </label>
          ))}
        </div>
        </details>
        {logInfo && <p className="hint log-status" role="status">{logInfo}</p>}
        {error && <p role="alert" className="error">Ошибка: {error}</p>}
      </div>

      <div className="charts monitoring-charts">
        {combined.map((c) => <div key={c.id}>
          <LiveChart title={c.title} series={c.series}
            onEdit={!running && !busy ? () => { setDraft({ id: c.id, title: c.title, keys: c.keys }); setDrawer("settings"); } : undefined}
            onRemove={!running && !busy ? () => setCharts((prev) => prev.filter((item) => item.id !== c.id)) : undefined} />
          {c.series.length !== c.keys.length && <p className="hint">Часть параметров этого набора недоступна на текущем ЭБУ.</p>}
        </div>)}
        {singles.map((series) => <LiveChart key={series[0].key} title={series[0].name} series={series} />)}
      </div>
      <div className="monitoring-bottom">
        <button onClick={() => setDrawer("settings")}>+ Настроить графики</button>
        <span className="hint">{combined.length + singles.length} графиков</span>
      </div>

      <Drawer open={drawer === "help"} title="Как пользоваться" onClose={() => setDrawer(null)}>
        <div className="help-intro"><span className="help-icon">i</span><p>Все данные — перед глазами.<br /><span>Настройте опрос один раз и следите за поездкой.</span></p></div>
        <section className="help-section"><span className="help-step">01</span><h3>Выберите параметры</h3>
          <p>Раскройте «Параметры мониторинга» и отметьте нужные значения. Каждое получит отдельный график. Параметры сводных графиков добавляются в опрос автоматически.</p>
          <p>Чем больше PID, тем ниже частота обновления. Чтобы изменить набор, остановите мониторинг.</p></section>
        <section className="help-section"><span className="help-step">02</span><h3>Читайте графики</h3>
          <p>На экране — последние 60 секунд. Цвет линии соответствует значению в легенде. Единицы измерения находятся сверху внутри графика; для разных единиц используются левая и правая шкалы.</p>
          <p>В настройках можно создать сводный график: до 4 линий и 2 единиц измерения. Наборы сохраняются на устройстве.</p></section>
        <section className="help-section"><span className="help-step">03</span><h3>Запишите поездку</h3>
          <p>Запустите мониторинг и нажмите «Запись лога». Формат и папка экспорта выбираются в настройках. При остановке запись экспортируется; открыть её можно в «Анализе логов».</p>
          <p>На Android мониторинг и запись продолжаются при смене вкладки и выключении экрана. «Остановить» или отключение адаптера завершает опрос и сохраняет запись.</p>
          <p>XLS предназначен только для экспорта в Excel. Для анализа в приложении используйте CSV или JSON.</p></section>
        <section className="help-section"><h3>Что показывают шаблоны</h3>
          {PRESETS.map((preset) => <p key={preset.title}><strong>{preset.title}.</strong> {preset.hint}</p>)}
          <p className="help-warning">Оценка расхода по MAF предполагает бензин и λ≈1: не учитывает обогащение и отсечку топлива, не подходит для дизеля и ГБО. Узкополосные лямбда-графики через ELM327 не заменяют осциллограф.</p></section>
      </Drawer>

      <Drawer open={drawer === "settings"} title="Настройки мониторинга" onClose={() => { setDrawer(null); setDraft(null); }}>
      <div className="settings-section">
        <h2>Экспорт логов</h2>
        <div className="form-row">
          <label>Формат
            <span className="pid-picker" role="group" aria-label="Формат экспорта">
              {FORMATS.map((f) => (
                <button key={f.id}
                  className={exportSettings?.format === f.id ? "chip on" : "chip"}
                  disabled={recording}
                  onClick={() => setFormat(f.id)}>
                  {f.label}
                </button>
              ))}
            </span>
          </label>
        </div>
        <div className="form-row">
          <label>Папка экспорта
            <span className="export-dir">
              <strong>{exportSettings?.dir_label ?? "…"}</strong>
              {exportSettings?.is_default_dir && <span className="badge">по умолчанию</span>}
            </span>
          </label>
          <button disabled={recording} onClick={pickDir}>Сменить…</button>
          {exportSettings && !exportSettings.is_default_dir && (
            <button disabled={recording} onClick={resetDir}>Сбросить</button>
          )}
        </div>
        {exportSettings?.format === "xls" && (
          <p className="hint">XLS — только экспорт: в «Анализе логов» открываются CSV и JSON. Для анализа записывайте CSV или JSON.</p>
        )}
      </div>

      <div className="settings-section">
        <h2>Конструктор сводных графиков</h2>
        {running && <p className="hint">Для изменения набора остановите мониторинг.</p>}
        <button disabled={running || busy} onClick={() => create()}>+ Создать график</button>
        <div className="presets">
          {PRESETS.map((preset) => {
            const presetKeys = preset.keys.map((k) => k === "fuel_rate" && !meta[k] ? FUEL_PID.key : k);
            const supported = presetKeys.every((k) => meta[k]);
            return <div key={preset.title} className="preset">
              <button disabled={!supported || running || busy} onClick={() => create(preset.title, presetKeys)}>{preset.title}</button>
              {!supported && <span className="hint">Не все параметры доступны на этом ЭБУ.</span>}
            </div>;
          })}
        </div>
        {draft && <div className="chart-builder">
          <div className="form-row"><label>Название<input maxLength={100} value={draft.title} disabled={running} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label></div>
          <div className="pid-picker">
            {available.map((p) => {
              const index = draft.keys.indexOf(p.key);
              const units = new Set(draft.keys.map((k) => meta[k]?.unit).filter(Boolean));
              const disabled = running || (index < 0 && (draft.keys.length >= 4 || (units.size >= 2 && !units.has(p.unit))));
              return <label key={p.key} className={index >= 0 ? "chip on" : "chip"} style={index >= 0 ? { color: CHART_COLORS[index], borderColor: CHART_COLORS[index] } : undefined}>
                <input type="checkbox" checked={index >= 0} disabled={disabled} onChange={() => setDraft({ ...draft, keys: index >= 0 ? draft.keys.filter((k) => k !== p.key) : [...draft.keys, p.key] })} />
                {p.name} ({p.unit})
              </label>;
            })}
          </div>
          <p className="hint">Выбрано: {draft.keys.length}/4. Первая единица — левая шкала, вторая — правая.</p>
          {draft.keys.some((k) => !meta[k]) && <p className="error">Некоторые сохранённые параметры недоступны. Удалите их из набора: {draft.keys.filter((k) => !meta[k]).map((k) => <button key={k} onClick={() => setDraft({ ...draft, keys: draft.keys.filter((key) => key !== k) })}>{k} ×</button>)}</p>}
          <div className="form-row">
            <button className="primary" disabled={running || !draft.title.trim() || !draft.keys.length || draft.keys.some((k) => !meta[k])} onClick={save}>Сохранить график</button>
            <button onClick={() => setDraft(null)}>Отмена</button>
          </div>
        </div>}
      </div>

      </Drawer>
    </section>
  );
}
