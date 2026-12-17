import { isDocumentVisibleToStudent, type StudentProfileTarget } from '@/utils/audience'

export interface AttentionDocumentCandidate {
  id: string
  tracks_completion?: boolean | null
  expires_at?: string | null
  target_departments: string[] | null
  target_semesters: number[] | null
  target_sections: string[] | null
}

export function countPendingAttentionDocuments(
  documents: AttentionDocumentCandidate[],
  completedDocIds: Set<string>,
  student: StudentProfileTarget,
  now: Date = new Date(),
): number {
  let pendingCount = 0

  for (const doc of documents) {
    if (doc.tracks_completion === false) continue
    if (doc.expires_at && new Date(doc.expires_at) <= now) continue
    if (completedDocIds.has(doc.id)) continue
    if (!isDocumentVisibleToStudent(doc, student)) continue
    pendingCount += 1
  }

  return pendingCount
}
