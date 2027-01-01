// The APK always ships the complete game. No service worker installation is needed.
export async function gameOffline(id,button,status) {
  if (button) button.hidden = true;
  if (status) status.textContent = "Доступно без интернета";
}
