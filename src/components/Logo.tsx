export function Logo({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  const big = size === 'lg';
  return (
    <div className="inline-flex flex-col items-center leading-none select-none">
      <div className={`logo-text ${big ? 'text-6xl sm:text-8xl' : 'text-2xl'} flex items-center`}>
        <span className="text-white bg-uno-red rounded-[18%] px-[.18em] -rotate-3 border-[.06em] border-white shadow-xl">UNO</span>
      </div>
      <div className={`logo-text ${big ? 'text-3xl sm:text-5xl mt-2' : 'text-sm mt-0.5'} text-uno-yellow tracking-widest`}>NO MERCY</div>
    </div>
  );
}
