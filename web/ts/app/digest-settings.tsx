import { h } from "../vendor/preact/index.js";

const categories = [
  ["posts", "Популярные публикации"],
  ["people", "Новые друзья по общим знакомым"],
  ["communities", "Открытые сообщества по интересам"],
  ["reactions", "Отметки «Нравится» и комментарии"],
  ["releases", "Новые треки исполнителей из подписок"],
  ["concerts", "Концерты этих исполнителей на ближайшую неделю"]
] as const;

export interface DigestPrefs {
  frequency: "daily" | "weekly";
  categories: string[];
}

export function DigestFields({ value, enabled, onChange }: {
  value?: DigestPrefs;
  enabled: boolean;
  onChange: (next: DigestPrefs) => void;
}) {
  const prefs: DigestPrefs = value ?? { frequency: "daily", categories: [] };
  return <fieldset class="digest-fields" disabled={!enabled}>
    <legend>Содержание сводки</legend>
    <label class="settings-row"><span>Как часто</span>
      <select value={prefs.frequency} onChange={e => onChange({ ...prefs, frequency: e.currentTarget.value === "weekly" ? "weekly" : "daily" })}>
        <option value="daily">Раз в день</option>
        <option value="weekly">Раз в неделю</option>
      </select>
    </label>
    <p class="muted">Сводка напоминает о непрочитанных уведомлениях. Выберите дополнительные темы, если хотите получать подборки и в дни без уведомлений.</p>
    {categories.map(([key, label]) => <label class="settings-row" key={key}>
      <span>{label}</span>
      <input type="checkbox" checked={prefs.categories.includes(key)}
        onChange={e => onChange({ ...prefs, categories: e.currentTarget.checked
          ? [...prefs.categories, key] : prefs.categories.filter(k => k !== key) })}/>
    </label>)}
    <button type="button" class="ghost" disabled={!prefs.categories.length}
      onClick={() => onChange({ ...prefs, categories: [] })}>Убрать все подборки</button>
    <p class="muted">Отправляем только на подтверждённый адрес. Рекомендации можно отключить здесь. Ссылка в письме отключит всю сводку. Письма о безопасности и чеки приходят отдельно.</p>
  </fieldset>;
}
