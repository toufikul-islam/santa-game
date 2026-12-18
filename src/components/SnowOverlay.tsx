import React, { useMemo } from "react";

interface SnowOverlayProps {
  intensity?: "gentle" | "blizzard";
}

interface Flake {
  id: number;
  left: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
}

export const SnowOverlay: React.FC<SnowOverlayProps> = ({ intensity = "gentle" }) => {
  const count = intensity === "blizzard" ? 42 : 18;

  const flakes = useMemo<Flake[]>(() => {
    return Array.from({ length: count }, (_, idx) => {
      const seed = (idx * 37 + 13) % 100;
      const speedBase = intensity === "blizzard" ? 4.5 : 8.5;
      return {
        id: idx,
        left: `${(idx * 17.3) % 100}%`,
        size: 3 + (seed % 5),
        duration: `${speedBase + (seed % 5)}s`,
        delay: `-${(seed / 100) * 8}s`,
        opacity: intensity === "blizzard" ? 0.55 + (seed % 40) / 100 : 0.25 + (seed % 35) / 100,
      };
    });
  }, [count, intensity]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden z-10"
    >
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="absolute -top-3 rounded-full bg-white"
          style={{
            left: flake.left,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            opacity: flake.opacity,
            animation: `snowFall ${flake.duration} linear ${flake.delay} infinite`,
          }}
        />
      ))}
    </div>
  );
};
