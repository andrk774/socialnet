// Reuse one player; bursts of realtime events should not overlap.
let audio: HTMLAudioElement | undefined;
let last = 0;
export function playNotificationSound() {
  if (Date.now() - last < 1500) return;
  last = Date.now();
  audio ??= new Audio('/static/sounds/notification.mp3');
  audio.volume = 0.5;
  audio.currentTime = 0;
  // Browsers may require a user interaction before allowing sound.
  void audio.play().catch(() => {});
}
