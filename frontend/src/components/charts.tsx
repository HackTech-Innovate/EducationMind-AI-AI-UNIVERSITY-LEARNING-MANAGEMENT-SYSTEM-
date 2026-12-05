import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const axis = { stroke: "#8296ad", fontSize: 10, tickLine: false, axisLine: false } as const;

export function ChartTooltip({
  active,
  payload,
  label,
  suffix = "%",
}: {
  active?: boolean;
  payload?: { name?: string; value?: number | string; color?: string }[];
  label?: string;
  suffix?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-ink-100 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-white/10 dark:bg-ink-900/95">
      {label && <p className="mb-1 font-semibold text-ink-700 dark:text-ink-200">{label}</p>}
      {payload.map((entry, index) => (
        <p key={index} className="flex items-center gap-1.5 text-ink-500 dark:text-ink-300">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: entry.color }} />
          {entry.name}: <span className="font-bold text-ink-800 dark:text-white">{entry.value}{suffix}</span>
        </p>
      ))}
    </div>
  );
}

export function PerformanceAreaChart({
  data,
  height = 260,
}: {
  data: { label: string; score: number }[];
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity={0.3} />
              <stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="4 6" stroke="rgba(130,150,173,0.28)" vertical={false} />
          <XAxis dataKey="label" {...axis} />
          <YAxis domain={[0, 100]} {...axis} width={38} />
          <Tooltip content={<ChartTooltip />} />
          <Area
            type="monotone"
            dataKey="score"
            name="Score"
            stroke="#1d4ed8"
            strokeWidth={2.5}
            fill="url(#scoreFill)"
            dot={{ r: 3, fill: "#1d4ed8", strokeWidth: 0 }}
            activeDot={{ r: 5, fill: "#1d4ed8", stroke: "#fff", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ActivityBarChart({
  data,
  height = 220,
}: {
  data: { day: string; minutes: number }[];
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -28, bottom: 0 }}>
          <CartesianGrid strokeDasharray="4 6" stroke="rgba(130,150,173,0.28)" vertical={false} />
          <XAxis dataKey="day" {...axis} />
          <YAxis {...axis} width={38} />
          <Tooltip content={<ChartTooltip suffix=" min" />} cursor={{ fill: "rgba(37,99,235,0.06)" }} />
          <Bar dataKey="minutes" name="Study time" radius={[6, 6, 0, 0]} maxBarSize={38}>
            {data.map((entry, index) => (
              <Cell key={index} fill={entry.minutes ? "#2563eb" : "#dbeafe"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function UsageBarChart({
  data,
  height = 220,
}: {
  data: { date: string; calls: number }[];
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -28, bottom: 0 }}>
          <CartesianGrid strokeDasharray="4 6" stroke="rgba(130,150,173,0.28)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(value: string) => value.slice(5)} {...axis} interval={4} />
          <YAxis {...axis} width={38} allowDecimals={false} />
          <Tooltip content={<ChartTooltip suffix="" />} cursor={{ fill: "rgba(37,99,235,0.06)" }} />
          <Bar dataKey="calls" name="AI calls" radius={[5, 5, 0, 0]} maxBarSize={22}>
            {data.map((entry, index) => (
              <Cell key={index} fill={entry.calls ? "#2563eb" : "#eff6ff"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MasteryDonut({ value, height = 160 }: { value: number; height?: number }) {
  const data = [
    { name: "Mastery", value: Math.max(0, Math.min(100, value)) },
    { name: "Remaining", value: Math.max(0, 100 - Math.min(100, value)) },
  ];
  return (
    <div className="relative" style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            innerRadius="72%"
            outerRadius="92%"
            startAngle={90}
            endAngle={-270}
            stroke="none"
            paddingAngle={1}
          >
            <Cell fill="#1d4ed8" />
            <Cell fill="#dbeafe" />
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-2xl font-extrabold text-ink-950 dark:text-white">{Math.round(value)}%</span>
        <span className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">mastery</span>
      </div>
    </div>
  );
}

export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-[220px] flex-col items-center justify-center gap-2 text-center text-xs text-ink-400">
      {children}
    </div>
  );
}
