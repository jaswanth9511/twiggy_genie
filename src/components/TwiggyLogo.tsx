export function TwiggyLogo({ size = 34 }: { size?: number }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-xl bg-[#FC8019] text-white shadow-sm shadow-orange-500/25"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={Math.round(size * 0.62)}
        height={Math.round(size * 0.62)}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Warm steam / flame rising from bowl */}
        <path d="M12 3.5c1.4 1.6 1.4 3.2 0 4.5" />
        <path d="M8.5 5.2c.9 1 .9 2 0 2.8" />
        <path d="M15.5 5.2c.9 1 .9 2 0 2.8" />
        {/* Crisp bowl */}
        <path d="M4 11.5h16a8 8 0 0 1-16 0Z" fill="currentColor" fillOpacity="0.18" />
        <path d="M8 20h8" />
      </svg>
    </div>
  );
}
