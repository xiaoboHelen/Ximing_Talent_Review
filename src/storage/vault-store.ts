import Dexie, { type Table } from "dexie";
import { seal, unseal, type Sealed } from "../crypto/vault";
import type { Project, ProjectMetadata } from "../domain/model";
import { projectMetadata, audit } from "../domain/model";
import { uniqueName, validateProject } from "../domain/project-registry";
export const db = new Dexie("talent-review-v1") as Dexie & {
  vaults: Table<{ id: string; sealed: Sealed }>;
  projects: Table<ProjectMetadata>;
};
db.version(1).stores({ vaults: "id" });
db.version(2).stores({
  vaults: "id",
  projects: "projectId, name, lastOpenedAt",
});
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
export async function listProjects() {
  return db.projects.orderBy("lastOpenedAt").reverse().toArray();
}
export async function hasLegacyOwner() {
  return exists("owner");
}
// localId is the storage identity; Project.id remains the exchange identity used by distributed files.
export async function saveProject(
  localId: string,
  project: Project,
  password: string,
  opened?: boolean,
): Promise<void>;
export async function saveProject(
  project: Project,
  password: string,
): Promise<void>;
export async function saveProject(
  a: string | Project,
  b: Project | string,
  c?: string,
  opened = false,
) {
  const localId = typeof a === "string" ? a : a.id;
  const project = (typeof a === "string" ? b : a) as Project;
  const password = (typeof a === "string" ? c : b) as string;
  const sealed = await seal(project, password);
  await db.transaction("rw", db.projects, db.vaults, async () => {
    const old = await db.projects.get(localId);
    if (!old)
      await db.projects.put({
        ...projectMetadata(project, new Date().toISOString()),
        projectId: localId,
      });
    const all = await db.projects.toArray();
    if (
      !project.name.trim() ||
      all.some((x) => x.projectId !== localId && x.name === project.name.trim())
    )
      throw Error("项目名称不能为空或与其他项目同名");
    project.name = project.name.trim();
    await db.vaults.put({ id: `project:${localId}`, sealed });
    await db.projects.put({
      ...projectMetadata(
        project,
        opened ? new Date().toISOString() : old?.lastOpenedAt,
      ),
      projectId: localId,
    });
  });
}
export async function addProject(
  project: Project,
  password: string,
  legacy = false,
) {
  validateProject(project);
  const localId = crypto.randomUUID();
  project = structuredClone(project);
  project.name = uniqueName(
    project.name,
    (await listProjects()).map((p) => p.name),
  );
  const sealed = await seal(project, password);
  // Verify before removing legacy data; then all database mutations are atomic.
  await unseal<Project>(sealed, password);
  await db.transaction("rw", db.projects, db.vaults, async () => {
    if (legacy && !(await db.vaults.get("owner")))
      throw Error("旧项目已迁移，请刷新列表");
    if ((await db.projects.toArray()).some((x) => x.name === project.name))
      throw Error("项目名称已被使用，请重试");
    await db.projects.add({
      ...projectMetadata(project, new Date().toISOString()),
      projectId: localId,
    });
    await db.vaults.add({ id: `project:${localId}`, sealed });
    if (legacy) await db.vaults.delete("owner");
  });
  return { localId, project };
}
export async function loadProject(id: string, password: string) {
  const p = await load<Project>(`project:${id}`, password);
  validateProject(p);
  return p;
}
export async function openProject(id: string, password: string) {
  const p = await loadProject(id, password);
  if (p.firstWizardShown === undefined) p.firstWizardShown = true;
  await saveProject(id, p, password, true);
  return p;
}
export async function deleteProject(id: string, password: string) {
  await loadProject(id, password);
  await db.transaction("rw", db.projects, db.vaults, async () => {
    await db.projects.delete(id);
    await db.vaults.delete(`project:${id}`);
  });
}
export async function migrateLegacy(password: string) {
  const p = await load<Project>("owner", password);
  validateProject(p);
  p.firstWizardShown = true;
  audit(p, "旧项目迁移", "迁移到本地项目列表");
  return addProject(p, password, true);
}
export async function importBackup(text: string, password: string) {
  const v = JSON.parse(text);
  if (v?.format !== "talent-backup" || v.version !== 1)
    throw Error("备份格式或版本不支持");
  const p = await unseal<Project>(v.data, password);
  validateProject(p);
  audit(p, "导入完整备份", "作为独立本地副本导入，保留业务项目及分发标识");
  return addProject(p, password);
}
