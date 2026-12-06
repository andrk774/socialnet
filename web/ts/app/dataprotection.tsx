import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect } from "../vendor/preact/hooks.js";
import { query, usePath } from "./router.js";
import { Icon } from "./shellparts.js";

const sections = [
  ["overview", "Главное", "shield"],
  ["privacy", "Моя приватность", "profile"],
  ["security", "Безопасность входа", "settings"],
  ["data", "Управление данными", "file"],
  ["rules", "Правила и документы", "bookmark"],
];
const documents = [
  ["privacy", "Персональные данные", "Какие данные обрабатывает сервис и для чего."],
  ["consent", "Согласие на обработку", "Условия согласия, которое вы даёте при регистрации."],
  ["terms", "Пользовательское соглашение", "Условия использования SocialNet."],
  ["community", "Правила сообщества", "Правила общения и публикации материалов."],
  ["moderation", "Модерация и обжалование", "Как рассматриваются нарушения и обращения."],
];
function ActionCard({ icon, title, text, href, action }: { icon: string; title: string; text: string; href: string; action: string }) {
  return <article class="protection-card"><span class="protection-icon"><Icon name={icon}/></span><h2>{title}</h2><p>{text}</p><a class="protection-action" href={href}>{action}<span aria-hidden="true"> →</span></a></article>;
}
export function DataProtectionPage({ standalone = false }: { standalone?: boolean }) {
  const path = usePath();
  const requested = query("section") ?? "overview";
  const current = sections.some(([key]) => key === requested) ? requested : "overview";
  useEffect(() => { const previous = document.title; document.title = "Защита данных · SocialNet"; return () => { document.title = previous; }; }, [path]);
  return <main class={`data-protection ${standalone ? "protection-public" : ""}`}>
    {standalone && <header class="protection-brand"><a href="/">SocialNet</a><a href="/">Войти в аккаунт →</a></header>}
    <header class="protection-hero">
      <div><span class="protection-eyebrow">ЦЕНТР ЗАЩИТЫ ДАННЫХ</span><h1>Ваше пространство.<br/>Ваши настройки.</h1><p>Выбирайте, что видно другим, управляйте входами и находите правила сервиса в одном месте.</p><a class="protection-primary" href="/settings?tab=privacy">Настроить приватность <span aria-hidden="true">→</span></a></div>
      <div class="protection-hero-symbol" aria-hidden="true"><Icon name="shield"/><span>Под вашим контролем</span></div>
    </header>
    <div class="protection-layout">
      <nav class="protection-nav" aria-label="Защита данных">{sections.map(([key, label, icon]) => <a key={key} href={`/data_protection?section=${key}`} aria-current={current === key ? "page" : undefined}><Icon name={icon}/>{label}</a>)}</nav>
      <div class="protection-content" key={current}>
        {current === "overview" && <><div class="protection-heading"><h2>Начните с важного</h2><p>Несколько настроек помогают сделать общение комфортнее.</p></div><div class="protection-grid">
          <ActionCard icon="profile" title="Кто видит ваш профиль" text="Настройте видимость профиля, списка друзей и статуса онлайн. Решите, кто может писать вам." href="/settings?tab=privacy" action="Проверить приватность"/>
          <ActionCard icon="shield" title="Где выполнен вход" text="Просмотрите устройства и завершите ненужные сеансы. Проверьте дополнительную защиту входа." href="/settings?tab=security" action="Открыть безопасность"/>
          <ActionCard icon="file" title="Ваши данные" text="Измените информацию о себе, проверьте доступ приложений или узнайте об удалении аккаунта." href="/data_protection?section=data" action="Управлять данными"/>
          <ActionCard icon="bookmark" title="Понятные правила" text="Соглашение, обработка данных, правила общения и порядок обжалования — без поиска по всему сайту." href="/data_protection?section=rules" action="Прочитать документы"/>
        </div></>}
        {current === "privacy" && <><div class="protection-heading"><h2>Решайте, чем делиться</h2><p>Настройки применяются в вашем аккаунте. Для изменения потребуется войти.</p></div><div class="protection-grid">
          <ActionCard icon="profile" title="Профиль и поиск" text="Выберите аудиторию профиля и друзей, скройте статус онлайн или отключите показ себя в поиске." href="/settings?tab=privacy" action="Настроить видимость"/>
          <ActionCard icon="message" title="Общение" text="Выберите, кто может отправлять сообщения. Управляйте списком заблокированных пользователей." href="/settings?tab=blocks" action="Открыть чёрный список"/>
          <ActionCard icon="bell" title="Уведомления" text="Оставьте нужные события и задайте тихие часы в своём часовом поясе." href="/settings?tab=notifications" action="Настроить уведомления"/>
        </div><aside class="protection-note"><strong>Перед публикацией</strong><p>Проверьте аудиторию материала. Изменение приватности не удаляет копии, которые другие люди уже сохранили или переслали.</p></aside></>}
        {current === "security" && <><div class="protection-heading"><h2>Позаботьтесь о входе</h2><p>Проверьте устройства, способы входа и приложения с доступом.</p></div><div class="protection-grid">
          <ActionCard icon="shield" title="Сеансы и защита" text="Посмотрите, где выполнен вход, завершите другие сеансы и проверьте настройку одноразовых кодов." href="/settings?tab=security" action="Проверить аккаунт"/>
          <ActionCard icon="grid" title="Доступ приложений" text="Просмотрите ранее выданные разрешения и отзовите доступ у приложений, которыми больше не пользуетесь." href="/settings?tab=security" action="Проверить разрешения"/>
        </div><section class="protection-panel"><h2>Полезные привычки</h2><ul><li>Используйте отдельный пароль для аккаунта.</li><li>Проверяйте адрес сайта перед вводом пароля или кода подтверждения.</li><li>Не отправляйте пароли и коды в переписке.</li><li>Если заметили незнакомый вход, завершите сеанс и проверьте безопасность аккаунта.</li></ul></section></>}
        {current === "data" && <><div class="protection-heading"><h2>Управляйте информацией о себе</h2><p>Переходите к нужному действию из этого центра.</p></div><div class="protection-grid">
          <ActionCard icon="profile" title="Информация профиля" text="Обновите имя, фотографию и сведения о себе." href="/edit" action="Редактировать профиль"/>
          <ActionCard icon="file" title="Вопрос о данных" text="Если нужно уточнить обработку ваших данных или обратиться по поводу доступа к ним, создайте обращение в поддержку." href="/support" action="Написать в поддержку"/>
          <ActionCard icon="settings" title="Удаление аккаунта" text="В разделе безопасности можно ознакомиться с последствиями удаления. Действие требует отдельного подтверждения." href="/settings?tab=security" action="Открыть настройки аккаунта"/>
        </div><details class="protection-panel"><summary>Что происходит с отправленными сообщениями?</summary><p>После удаления аккаунта уже отправленные сообщения остаются у собеседников от удалённого аккаунта. Перед подтверждением прочитайте полный список последствий в настройках безопасности.</p></details></>}
        {current === "rules" && <><div class="protection-heading"><h2>Правила и документы</h2><p>Здесь собраны действующие документы SocialNet. Каждый открывается на отдельной странице.</p></div><div class="protection-documents">{documents.map(([key,title,text]) => <a key={key} href={`/legal/${key}`} data-external><span class="protection-icon"><Icon name="file"/></span><span><strong>{title}</strong><span>{text}</span></span><span aria-hidden="true">↗</span></a>)}</div><aside class="protection-note"><strong>Нужны пояснения?</strong><p>Если формулировка непонятна или возник вопрос о ваших данных, <a href="/support">напишите в поддержку</a>.</p></aside></>}
      </div>
    </div>
    <footer class="protection-footer"><span>SocialNet · Защита данных</span><a href="/help">Помощь</a><a href="/legal/privacy" data-external>Политика обработки данных</a></footer>
  </main>;
}
