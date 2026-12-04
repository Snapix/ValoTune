import PulseHeart from './PulseHeart';

/** App-wide like button: PulseHeart wired to the app's colour tokens. */
export default function LikeButton({ liked, onToggle, size = 34, label }: { liked: boolean; onToggle: () => void; size?: number; label?: string }) {
  return <PulseHeart liked={liked} onChange={() => onToggle()} size={size} corner={size / 2} pillColor="transparent"
    idleColor="var(--muted)" likedColor="#ff4d6d" textColor="var(--ink)" idleOutline ariaLabel={label || (liked ? 'Unlike song' : 'Like song')} />;
}
