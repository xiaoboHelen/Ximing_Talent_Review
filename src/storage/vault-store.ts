import Dexie, { type Table } from "dexie";
import { seal, unseal, type Sealed } from "../crypto/vault";
const db = new Dexie("talent-review-v1") as Dexie & {
  vaults: Table<{ id: string; sealed: Sealed }>;
};
db.version(1).stores({ vaults: "id" });
export async function exists(id: string) {
  return !!(await db.vaults.get(id));
}
export async function save(id: string, data: unknown, password: string) {
  await db.vaults.put({ id, sealed: await seal(data, password) });
}
export async function load<T>(id: string, password: string): Promise<T> {
  const row = await db.vaults.get(id);
  if (!row) throw Error("当前浏览器没有项目，请创建或导入备份");
  return unseal<T>(row.sealed, password);
}
