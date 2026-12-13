import {h, Fragment} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {ErrorLine, Loading, useLoad} from "./ui.js";

interface Group {
  name: string;
  methods: number;
  available: string;
  missing: string;
}
interface Method {
  reference_method: string;
  group: string;
  status_code: string;
  status: string;
  local_route: string;
  note: string;
  third_party_access: string;
  source_url: string;
  parameters: string;
  token_types: string;
}
interface Comparison {
  source: string;
  source_url: string;
  warning: string;
  method_count: number;
  group_count: number;
  groups: Group[];
  methods: Method[];
}

export function APIComparison() {
  const data = useLoad(async () => {
    const response = await fetch('/static/api-comparison.json');
    if (!response.ok) throw new Error('Не удалось загрузить сопоставление');
    return await response.json() as Comparison;
  }, []);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [status, setStatus] = useState('');
  const [limit, setLimit] = useState(50);
  const rows = data.data?.methods.filter(method =>
    (!group || method.group === group) &&
    (!status || method.status_code === status) &&
    `${method.reference_method} ${method.local_route} ${method.note}`.toLowerCase().includes(query.toLowerCase())
  ) ?? [];
  const selected = data.data?.groups.find(item => item.name === group);

  return <section class="library-panel">
    <h1>Сопоставление с эталонной схемой API</h1>
    <ErrorLine error={data.error}/>
    {!data.data && !data.error ? <Loading/> : data.data && <>
      <p>{data.data.source}. {data.data.method_count} методов в {data.data.group_count} группах.</p>
      <p>{data.data.warning}</p>
      <p><a href={data.data.source_url} target="_blank" rel="noopener noreferrer">Официальный источник ↗</a></p>
      <label>Группа методов<select value={group} onChange={event => {setGroup(event.currentTarget.value); setLimit(50)}}>
        <option value="">Все группы</option>
        {data.data.groups.map(item => <option key={item.name} value={item.name}>{item.name} · {item.methods}</option>)}
      </select></label>
      {selected && <div class="info-notice">
        <p><strong>Уже есть:</strong> {selected.available}</p>
        <p><strong>Что добавить или уточнить:</strong> {selected.missing}</p>
      </div>}
      <label>Результат сверки<select value={status} onChange={event => {setStatus(event.currentTarget.value); setLimit(50)}}>
        <option value="">Все результаты</option>
        <option value="gap">Аналог операции не найден</option>
        <option value="partial">Частично</option>
        <option value="related">Есть близкая функция</option>
        <option value="review">Нужна дополнительная сверка</option>
      </select></label>
      <label>Поиск по методу и описанию<input type="search" value={query} onInput={event => {setQuery(event.currentTarget.value); setLimit(50)}}/></label>
      <p aria-live="polite">Найдено: {rows.length}</p>
      <div style={{overflowX: 'auto'}}><table>
        <thead><tr><th>Метод из схемы</th><th>Результат</th><th>Связанная операция SocialNet</th></tr></thead>
        <tbody>{rows.slice(0, limit).map(method => <tr key={method.reference_method}>
          <td><a href={method.source_url} target="_blank" rel="noopener noreferrer"><code>{method.reference_method}</code></a>
            <details><summary>Параметры и токены из схемы</summary><p>{method.parameters || 'Параметры не указаны'}</p><p>{method.token_types}</p></details>
          </td>
          <td><strong>{method.status}</strong><p>{method.note}</p></td>
          <td><code>{method.local_route || '—'}</code><p>{method.third_party_access}</p></td>
        </tr>)}</tbody>
      </table></div>
      {rows.length > limit && <button onClick={() => setLimit(limit + 50)}>Показать ещё</button>}
      <details><summary>Все направления</summary>{data.data.groups.map(item => <div key={item.name}>
        <h2>{item.name}</h2><p>Уже есть: {item.available}</p><p>Что добавить или уточнить: {item.missing}</p>
      </div>)}</details>
    </>}
  </section>;
}
