const AVATAR_COLORS = [
  "bg-[#5865F2]",
  "bg-[#23A55A]",
  "bg-[#F0B232]",
  "bg-[#EB459E]",
  "bg-[#ED4245]",
  "bg-[#00A8FC]",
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
        className={`${sizeClasses} ${colorClass} rounded-full flex items-center justify-center font-bold text-white select-none`}
      >
        {initials}
      </div>
      {online && (
        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#23A55A] border-2 border-[#232428]" />
      )}
    </div>
  );
}
