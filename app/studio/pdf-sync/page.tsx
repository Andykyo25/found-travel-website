import { StudioHeader } from "@/app/components/StudioHeader";
import { DrivePdfPanel, type DrivePdfRow } from "@/app/components/DrivePdfPanel";
import { getSiteContentWithMeta } from "@/lib/site-content";
import { requireStudioUser } from "@/lib/studio-auth";
import { driveHoldDays, drivePlanKey, drivePlanStatus, suggestDriveFile, type DrivePdfLinks } from "@/lib/drive-pdf";
import { readDriveFiles, readDrivePdfStateFresh } from "@/lib/drive-pdf-store";
import { isDrivePdfSyncRunning } from "@/lib/drive-pdf-sync";
import { isTourFeedConfigured } from "@/lib/tour-feed-sync";
import { tripPdfKeyFromDocumentUrl } from "@/lib/storage-keys";

export const dynamic = "force-dynamic";

export const metadata = { title: "PDF 同步", robots: { index: false, follow: false } };

export default async function StudioPdfSyncPage() {
  const user = await requireStudioUser();
  const [{ content }, { state, links }, fileList] = await Promise.all([
    getSiteContentWithMeta(),
    readDrivePdfStateFresh().catch(() => ({ state: null, links: {} as DrivePdfLinks })),
    readDriveFiles().catch(() => null),
  ]);
  const files = fileList?.files ?? [];
  const fileById = new Map(files.map((file) => [file.id, file]));

  const rows: DrivePdfRow[] = content.trips.flatMap((trip) =>
    trip.plans.flatMap((plan): DrivePdfRow[] => {
      if (plan.documentType !== "pdf" || !tripPdfKeyFromDocumentUrl(plan.documentUrl)) return [];
      const key = drivePlanKey(trip.id, plan.id);
      const entry = state?.plans[key];
      const manual = links[key] ?? "";
      const status = drivePlanStatus(trip.id, plan, state, links);
      // 檔名對不到：給一個名稱最接近的檔讓業務確認（不會自動套用）。
      const suggested =
        (status === "unmatched" || status === "missing") && files.length > 0
          ? suggestDriveFile(entry?.driveName || entry?.sourceName || "", files)
          : null;
      return [
        {
          key,
          tripId: trip.id,
          planId: plan.id,
          tripTitle: trip.title,
          planLabel: [plan.airline, plan.title].filter(Boolean).join("・"),
          status,
          manual,
          suggestion: suggested && suggested.id !== entry?.driveId ? { id: suggested.id, name: suggested.name, path: suggested.path } : null,
          driveName: entry?.driveName ?? "",
          drivePath: entry?.drivePath ?? "",
          driveModified: (entry?.driveId && fileById.get(entry.driveId)?.modified) || "",
          replacedAt: entry?.replacedAt ?? "",
          sourceName: entry?.sourceName ?? "",
          candidates: (entry?.candidates ?? []).flatMap((id) => {
            const file = fileById.get(id);
            return file ? [{ id, name: file.name, path: file.path }] : [];
          }),
        },
      ];
    }),
  );

  return (
    <main className="studio-shell">
      <StudioHeader email={user.email} active="pdf-sync" />
      <section className="studio-panel">
        <div className="studio-section">
          <div className="studio-section-heading">
            <div>
              <h2>PDF 同步</h2>
              <p>
                官網會定時去看業務系統 Google Drive 上的行程 PDF，Drive 上的檔比官網的新，就自動換上，每日行程也會一起更新。
                這裡只讀業務系統與 Drive，不會改動那邊任何東西；換下來的舊 PDF 會保留，後台行程管理裡看到的仍是原本上傳的檔。
              </p>
            </div>
          </div>
          {state?.fingerprintImpact && <p>
            上次同步，同一批既有方案的「需要決定」從 {state.fingerprintImpact.reviewedBefore} 筆變為 {state.fingerprintImpact.reviewedAfter} 筆。
            其中 {state.fingerprintImpact.clearedByHash} 筆因內容指紋解除待審，另有 {state.fingerprintImpact.formerlyMissing} 筆原本找不到來源、這次已對上。
          </p>}
          <DrivePdfPanel
            configured={isTourFeedConfigured()}
            running={isDrivePdfSyncRunning()}
            syncedAt={state?.syncedAt || null}
            error={state?.error ? { text: state.error, at: state.errorAt ?? "" } : null}
            held={(state?.heldFolders ?? []).map((folder) => ({
              ...folder,
              until: new Date(Date.parse(folder.since) + driveHoldDays * 24 * 60 * 60_000).toISOString(),
            }))}
            rows={rows}
            files={files.map(({ id, name, path, modified }) => ({ id, name, path, modified }))}
          />
        </div>
      </section>
    </main>
  );
}
