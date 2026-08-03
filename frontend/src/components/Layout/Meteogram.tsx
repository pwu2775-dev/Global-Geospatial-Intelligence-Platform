/** Windy 风格气象图表（SVG 折线/柱状气象图）。 */

interface Hour {
  time: string;
  temperature_2m?: number | null;
  apparent_temperature?: number | null;
  relative_humidity_2m?: number | null;
  precipitation?: number | null;
  precipitation_probability?: number | null;
  wind_speed_10m?: number | null;
  wind_gusts_10m?: number | null;
  wind_direction_10m?: number | null;
  pressure_msl?: number | null;
  cloud_cover?: number | null;
}

const HOURS = 48;
const PX = 13;            // 每小时像素宽
const PAD_L = 0;

function num(v: number | null | undefined, d = 0): number {
  return v == null || Number.isNaN(v) ? d : v;
}

// 折线 path
function linePath(vals: number[], w: number, h: number, vmin: number, vmax: number, n: number): string {
  const span = vmax - vmin || 1;
  const step = w / Math.max(n - 1, 1);
  return vals.map((v, i) => {
    const x = PAD_L + i * step;
    const y = h - ((v - vmin) / span) * h;
    return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

function Axis({ hours, width }: { hours: Hour[]; width: number }) {
  const step = width / Math.max(hours.length - 1, 1);
  const ticks: { x: number; label: string; major: boolean }[] = [];
  hours.forEach((hr, i) => {
    const d = new Date(hr.time);
    const h = d.getHours();
    if (h % 6 === 0) {
      ticks.push({ x: i * step, label: h === 0 ? `${d.getMonth() + 1}/${d.getDate()}` : `${h}时`, major: h === 0 });
    }
  });
  return (
    <svg width={width} height={16} style={{ display: "block" }}>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={t.x} y1={0} x2={t.x} y2={3} stroke="var(--border-strong)" strokeWidth={1} />
          <text x={t.x} y={13} fontSize={8} fill={t.major ? "var(--text-dim)" : "var(--text-muted)"}
            fontFamily="var(--font-mono)" textAnchor="middle">{t.label}</text>
        </g>
      ))}
    </svg>
  );
}

function ChartBlock({ title, children, height, width }: { title: string; children: React.ReactNode; height: number; width: number }) {
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ fontSize: 9, color: "var(--text-muted)", letterSpacing: "0.06em", marginBottom: 2 }}>{title}</div>
      <svg width={width} height={height} style={{ display: "block" }}>{children}</svg>
    </div>
  );
}

export default function Meteogram({ hourly }: { hourly: Hour[] }) {
  const hours = hourly.slice(0, HOURS);
  if (hours.length < 2) return null;
  const n = hours.length;
  const W = n * PX;

  // 温度
  const temp = hours.map((h) => num(h.temperature_2m));
  const feels = hours.map((h) => num(h.apparent_temperature, NaN)).map((v, i) => Number.isNaN(v) ? temp[i] : v);
  const tmin = Math.min(...temp, ...feels) - 1, tmax = Math.max(...temp, ...feels) + 1;

  // 降水（柱）+ 概率（线）
  const precip = hours.map((h) => num(h.precipitation));
  const pmax = Math.max(0.5, ...precip);
  const prob = hours.map((h) => num(h.precipitation_probability));

  // 风速 + 阵风
  const wind = hours.map((h) => num(h.wind_speed_10m));
  const gust = hours.map((h) => num(h.wind_gusts_10m, NaN)).map((v, i) => Number.isNaN(v) ? wind[i] : v);
  const wmax = Math.max(5, ...gust);

  // 云量
  const cloud = hours.map((h) => num(h.cloud_cover));

  // 气压
  const pres = hours.map((h) => num(h.pressure_msl, 1013));
  const prmin = Math.min(...pres) - 1, prmax = Math.max(...pres) + 1;

  const H_T = 56, H_P = 38, H_W = 42, H_C = 22, H_PR = 36;
  const stepX = W / Math.max(n - 1, 1);

  return (
    <div style={{ overflowX: "auto", overflowY: "hidden", paddingBottom: 4 }}>
      <div style={{ width: W }}>
        {/* 温度 */}
        <ChartBlock title={`温度 / 体感 °C  (${Math.round(tmin)}~${Math.round(tmax)})`} height={H_T} width={W}>
          <path d={linePath(feels, W, H_T, tmin, tmax, n)} fill="none" stroke="#d8a840" strokeWidth={1} strokeDasharray="3,2" opacity={0.7} />
          <path d={linePath(temp, W, H_T, tmin, tmax, n)} fill="none" stroke="#f8704a" strokeWidth={1.6} />
          {temp.map((v, i) => i % 6 === 0 ? (
            <text key={i} x={i * stepX} y={Math.max(8, H_T - ((v - tmin) / (tmax - tmin || 1)) * H_T - 3)}
              fontSize={8} fill="var(--text-dim)" fontFamily="var(--font-mono)" textAnchor="middle">{Math.round(v)}</text>
          ) : null)}
        </ChartBlock>

        {/* 降水 */}
        <ChartBlock title={`降水 mm / 概率 %`} height={H_P} width={W}>
          {precip.map((v, i) => {
            const bh = (v / pmax) * H_P;
            return <rect key={i} x={i * stepX - stepX * 0.35} y={H_P - bh} width={stepX * 0.7} height={bh} fill="#3b82f6" opacity={0.8} />;
          })}
          <path d={linePath(prob.map((p) => (p / 100) * pmax), W, H_P, 0, pmax, n)} fill="none" stroke="#48a8d8" strokeWidth={1} opacity={0.7} strokeDasharray="2,2" />
        </ChartBlock>

        {/* 风速 + 阵风 + 风向 */}
        <ChartBlock title={`风速 / 阵风 km/h  (峰 ${Math.round(wmax)})`} height={H_W} width={W}>
          <path d={linePath(gust, W, H_W, 0, wmax, n)} fill="none" stroke="#7dffb0" strokeWidth={1} strokeDasharray="3,2" opacity={0.6} />
          <path d={linePath(wind, W, H_W, 0, wmax, n)} fill="none" stroke="#44ff88" strokeWidth={1.4} />
          {hours.map((h, i) => i % 3 === 0 && h.wind_direction_10m != null ? (
            <g key={i} transform={`translate(${i * stepX}, ${H_W - 6}) rotate(${h.wind_direction_10m})`}>
              <path d="M0,-3 L0,3 M0,-3 L-1.5,-1 M0,-3 L1.5,-1" stroke="var(--text-dim)" strokeWidth={0.7} fill="none" />
            </g>
          ) : null)}
        </ChartBlock>

        {/* 云量 */}
        <ChartBlock title="云量 %" height={H_C} width={W}>
          {cloud.map((v, i) => (
            <rect key={i} x={i * stepX - stepX * 0.45} y={0} width={stepX * 0.9} height={H_C}
              fill="#cfd8e6" opacity={0.06 + (v / 100) * 0.5} />
          ))}
        </ChartBlock>

        {/* 气压 */}
        <ChartBlock title={`海平面气压 hPa  (${Math.round(prmin)}~${Math.round(prmax)})`} height={H_PR} width={W}>
          <path d={linePath(pres, W, H_PR, prmin, prmax, n)} fill="none" stroke="#c08cf0" strokeWidth={1.3} />
        </ChartBlock>

        <Axis hours={hours} width={W} />
      </div>
    </div>
  );
}
