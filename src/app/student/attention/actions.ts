'use server'

import { verifyStudentSession, verifyAdminAction } from '@/utils/auth'
import { isDocumentVisibleToStudent } from '@/utils/audience'
import { getErrorMessage } from '@/utils/errors'
import { revalidatePath } from 'next/cache'

export async function markDocumentCompleted(documentId: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (!documentId) return { success: false, error: 'Document ID is required' }
    const auth = await verifyStudentSession()
    if (!auth.authorized || !auth.student) {
      return { success: false, error: auth.error || 'Active student authentication required' }
    }

    const supabase = auth.supabase

    // 1. Fetch document title snapshot
    const { data: doc, error: docError } = await supabase
      .from('documents')
      .select('title')
      .eq('id', documentId)
      .single()

    if (docError || !doc) {
      return { success: false, error: 'Document not found' }
    }

    // 2. Insert completion idempotently (students do not have UPDATE privilege on completions)
    const { data: existing, error: existingError } = await supabase
      .from('document_completions')
      .select('id')
      .eq('student_id', auth.student.id)
      .eq('document_id', documentId)
      .maybeSingle()

    if (existingError) return { success: false, error: existingError.message }
    if (existing) return { success: true }

    const nowIso = new Date().toISOString()
    const { error: insertError } = await supabase
      .from('document_completions')
      .insert({
        student_id: auth.student.id,
        document_id: documentId,
        document_title: doc.title,
        completed_at: nowIso,
        updated_at: nowIso,
      })

    if (insertError && insertError.code !== '23505') {
      return { success: false, error: insertError.message }
    }
    revalidatePath('/student', 'layout')
    revalidatePath('/student')
    revalidatePath('/student/attention')
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: getErrorMessage(error) }
  }
}

export async function unmarkDocumentCompleted(documentId: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (!documentId) return { success: false, error: 'Document ID is required' }
    const auth = await verifyStudentSession()
    if (!auth.authorized || !auth.student) {
      return { success: false, error: auth.error || 'Active student authentication required' }
    }

    const { data: existing, error: fetchError } = await auth.supabase
      .from('document_completions')
      .select('id, verified_at, verified_by')
      .eq('student_id', auth.student.id)
      .eq('document_id', documentId)
      .maybeSingle()

    if (fetchError) return { success: false, error: fetchError.message }
    if (!existing) return { success: true }
    if (existing.verified_at || existing.verified_by) {
      return { success: false, error: 'Verified completions cannot be unmarked.' }
    }

    const { error } = await auth.supabase
      .from('document_completions')
      .delete()
      .eq('id', existing.id)
      .eq('student_id', auth.student.id)

    if (error) return { success: false, error: error.message }
    revalidatePath('/student', 'layout')
    revalidatePath('/student')
    revalidatePath('/student/attention')
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: getErrorMessage(error) }
  }
}

// Aliases for compatibility
export async function markNoticeFinished(noticeId: string) {
  return markDocumentCompleted(noticeId)
}

export async function markNoticeUnfinished(noticeId: string) {
  return unmarkDocumentCompleted(noticeId)
}

async function setCompletionVerificationState(
  completionId: string,
  verified: boolean,
): Promise<{ success: boolean; error?: string }> {
  try {
    const trimmedId = completionId?.trim()
    if (!trimmedId) {
      return { success: false, error: 'Completion ID is required' }
    }

    const auth = await verifyAdminAction()
    if (!auth.authorized || !auth.admin) {
      return { success: false, error: 'Admin privileges required' }
    }

    const nowIso = new Date().toISOString()
    const { data: updated, error } = await auth.supabase
      .from('document_completions')
      .update(
        verified
          ? {
              verified_by: auth.admin.id,
              verified_at: nowIso,
              updated_at: nowIso,
            }
          : {
              verified_by: null,
              verified_at: null,
              updated_at: nowIso,
            },
      )
      .eq('id', trimmedId)
      .select('id')
      .maybeSingle()

    if (error) return { success: false, error: error.message }
    if (!updated) return { success: false, error: 'Completion record not found' }

    revalidatePath('/admin/completions')
    revalidatePath('/admin')
    revalidatePath('/student', 'layout')
    revalidatePath('/student/attention')
    return { success: true }
  } catch (error: unknown) {
    return { success: false, error: getErrorMessage(error) }
  }
}

/**
 * Verifies a completion record (Admin/faculty action).
 */
export async function verifyCompletion(completionId: string): Promise<{ success: boolean; error?: string }> {
  return setCompletionVerificationState(completionId, true)
}

/**
 * Reverts verification on a completion record (Admin/faculty action).
 */
export async function unverifyCompletion(completionId: string): Promise<{ success: boolean; error?: string }> {
  return setCompletionVerificationState(completionId, false)
}

export async function findAttentionDocument(query: string): Promise<{
  success: boolean
  document?: { id: string; title: string }
  error?: string
}> {
  try {
    const auth = await verifyStudentSession()
    if (!auth.authorized || !auth.student) {
      return { success: false, error: 'Active student authentication required' }
    }

    const student = auth.student
    const normalizedQuery = query.trim().toLowerCase()

    const { data: documents, error } = await auth.supabase
      .from('documents')
      .select('id, title, category, tracks_completion, target_departments, target_semesters, target_sections')
      .eq('status', 'published')

    if (error) return { success: false, error: error.message }

    const matches = (documents ?? []).filter((doc) =>
      isDocumentVisibleToStudent(doc, {
        department: student.department,
        semester: student.semester,
        section: student.section,
      }) &&
      doc.tracks_completion &&
      doc.title.toLowerCase().includes(normalizedQuery)
    )

    if (matches.length !== 1) {
      return {
        success: false,
        error: matches.length > 1
          ? 'I found more than one matching item. Please specify the exact title.'
          : 'I could not find a matching active attention item.',
      }
    }

    return { success: true, document: { id: matches[0].id, title: matches[0].title } }
  } catch (error: unknown) {
    return { success: false, error: getErrorMessage(error) }
  }
}

export async function findAttentionNotice(query: string) {
  const result = await findAttentionDocument(query)
  return {
    success: result.success,
    notice: result.document,
    error: result.error,
  }
}
