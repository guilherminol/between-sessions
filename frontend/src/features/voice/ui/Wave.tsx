/** Seven bars driven by real levels; the calm CSS animation when levels are unavailable (D-09). */
export interface WaveProps {
  levels: number[] | null;
  paused?: boolean;
}

export function Wave({ levels, paused = false }: WaveProps) {
  const calm = levels === null;
  const cls = ['vs-waves', calm ? 'vs-waves--calm' : '', paused ? 'vs-waves--paused' : '']
    .filter(Boolean)
    .join(' ');
  const bars = calm ? Array.from({ length: 7 }, () => 8) : levels.map((level) => 8 + level * 22);
  return (
    <div className={cls} aria-hidden="true">
      {bars.map((height, i) => (
        <i key={i} style={calm ? undefined : { height: `${height.toFixed(1)}px` }} />
      ))}
    </div>
  );
}
