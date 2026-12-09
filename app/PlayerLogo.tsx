import Image from "next/image";

export function PlayerLogo({ className, alt = "Sushi Game for You" }: { className?: string; alt?: string }) {
  return (
    <Image
      className={className}
      src="/assets/sushi.png"
      width={64}
      height={64}
      alt={alt}
      draggable={false}
      unoptimized
    />
  );
}
