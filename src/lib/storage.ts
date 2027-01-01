import JSZip from 'jszip';
import type { ImportedAsset, MotionTemplate, ProjectRecord } from '@/types/studio';

const DB_NAME = 'CodeToVideoStudioDB';
const DB_VERSION = 1;
let dbInstance: IDBDatabase | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbInstance) return Promise.resolve(dbInstance);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('templates')) {
        db.createObjectStore('templates', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = (e) => {
      dbInstance = (e.target as IDBOpenDBRequest).result;
      resolve(dbInstance);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveProject(projectData: ProjectRecord): Promise<ProjectRecord> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['projects', 'meta'], 'readwrite');
    const record: ProjectRecord = {
      ...projectData,
      updatedAt: Date.now(),
    };
    tx.objectStore('projects').put(record);
    tx.objectStore('meta').put({ key: 'lastActiveProjectId', value: record.id });
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getProject(id: string): Promise<ProjectRecord | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readonly');
    const req = tx.objectStore('projects').get(id);
    req.onsuccess = () => resolve((req.result as ProjectRecord) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllProjects(): Promise<ProjectRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readonly');
    const req = tx.objectStore('projects').getAll();
    req.onsuccess = () => {
      const list = (req.result as ProjectRecord[]) || [];
      list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    tx.objectStore('projects').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLastActiveProjectId(): Promise<string | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readonly');
    const req = tx.objectStore('meta').get('lastActiveProjectId');
    req.onsuccess = () => resolve(req.result ? (req.result.value as string) : null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCustomTemplate(tpl: MotionTemplate): Promise<MotionTemplate> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('templates', 'readwrite');
    tx.objectStore('templates').put(tpl);
    tx.oncomplete = () => resolve(tpl);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCustomTemplates(): Promise<MotionTemplate[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('templates', 'readonly');
    const req = tx.objectStore('templates').getAll();
    req.onsuccess = () => resolve((req.result as MotionTemplate[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function exportProjectToZip(projectState: ProjectRecord): Promise<Blob> {
  const zip = new JSZip();
  const mediaFolder = zip.folder('media');

  const serializableImported = [];
  const importedList = projectState.importedAssets || [];
  for (let i = 0; i < importedList.length; i++) {
    const asset = importedList[i];
    const safeFileName = `imported_${i}_${asset.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    if (asset.blob && mediaFolder) {
      mediaFolder.file(safeFileName, asset.blob);
    }
    serializableImported.push({
      id: asset.id,
      name: asset.name,
      type: asset.type,
      mimeType: asset.mimeType || 'application/octet-stream',
      width: asset.width || 0,
      height: asset.height || 0,
      zipPath: `media/${safeFileName}`,
    });
  }

  const serializableGenerated = (projectState.generatedAssets || []).map((g) => ({
    id: g.id,
    name: g.name,
    type: g.type,
    shapeType: g.shapeType,
    color: g.color,
    text: g.text,
    width: g.width,
    height: g.height,
  }));

  const manifest = {
    version: '3.1',
    id: projectState.id,
    name: projectState.name,
    aspect: projectState.aspect,
    duration: projectState.duration,
    globalAnimSpeed: projectState.globalAnimSpeed !== undefined ? projectState.globalAnimSpeed : 1,
    clips: projectState.clips,
    importedAssets: serializableImported,
    generatedAssets: serializableGenerated,
  };

  zip.file('project.json', JSON.stringify(manifest, null, 2));
  return await zip.generateAsync({ type: 'blob' });
}

interface ZipManifestAsset {
  id: string;
  name: string;
  type: ImportedAsset['type'];
  mimeType: string;
  width?: number;
  height?: number;
  zipPath: string;
}

export async function importProjectFromZip(zipFile: File): Promise<ProjectRecord> {
  const zip = await JSZip.loadAsync(zipFile);
  const projectFile = zip.file('project.json');
  if (!projectFile) {
    throw new Error('Invalid backup ZIP: missing project.json');
  }

  const manifest = JSON.parse(await projectFile.async('text'));
  const restoredImported: ImportedAsset[] = [];
  const rawImported: ZipManifestAsset[] = manifest.importedAssets || manifest.assets || [];

  for (const item of rawImported) {
    const fileEntry = zip.file(item.zipPath);
    if (fileEntry) {
      const arrayBuf = await fileEntry.async('arraybuffer');
      const blob = new Blob([arrayBuf], { type: item.mimeType });
      restoredImported.push({
        id: item.id,
        name: item.name,
        type: item.type,
        mimeType: item.mimeType,
        width: item.width || 0,
        height: item.height || 0,
        blob,
      });
    }
  }

  return {
    id: 'proj_' + Date.now(),
    name: (manifest.name || 'Restored Project') + ' (Restored)',
    aspect: manifest.aspect || '16:9',
    duration: manifest.duration || 10,
    globalAnimSpeed:
      manifest.globalAnimSpeed !== undefined ? Number(manifest.globalAnimSpeed) : 1,
    clips: manifest.clips || [],
    importedAssets: restoredImported,
    generatedAssets: manifest.generatedAssets || [],
  };
}
