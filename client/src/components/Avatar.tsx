import { avatarColor, initials } from "../lib/format";

interface AvatarProps {
  name: string;
  seed?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZES = {
  sm: "h-8 w-8 text-[10px]",
  md: "h-10 w-10 text-xs",
  lg: "h-12 w-12 text-sm",
};

export default function Avatar({
  name,
  seed = name,
  size = "md",
  className = "",
}: AvatarProps) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold tracking-wide ${SIZES[size]} ${avatarColor(seed)} ${className}`}
      title={name}
    >
      {initials(name)}
    </div>
  );
}
