const AVATAR_COLORS = [
  "bg-rose-600",
  "bg-amber-600",
  "bg-emerald-600",
  "bg-sky-600",
  "bg-violet-600",
  "bg-pink-600",
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

interface UserAvatarProps {
  name: string;
  size?: "sm" | "md" | "lg";
  online?: boolean;
}

export function UserAvatar({ name, size = "md", online }: UserAvatarProps) {
  const colorClass = AVATAR_COLORS[hashName(name) % AVATAR_COLORS.length];
  const sizeClasses =
    size === "sm"
      ? "w-8 h-8 text-xs"
      : size === "lg"
      ? "w-10 h-10 text-sm"
      : "w-9 h-9 text-xs";

  const initials = name.trim().slice(0, 2).toUpperCase() || "??";

  return (
    <div className="relative shrink-0">
      <div
        className={`${sizeClasses} ${colorClass} rounded-full flex items-center justify-center font-bold text-white select-none ring-1 ring-white/15`}
      >
        {initials}
      </div>
      {online && (
        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#111114]" />
      )}
    </div>
  );
}
