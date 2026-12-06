import { h } from "../vendor/preact/index.js";
import { me } from "./session.js";
import { UsersTab } from "./admin.js";
export function UsersPage(){
 return me()?.role === "admin" ? <UsersTab/> : <section><h1>Нет доступа</h1></section>;
}
