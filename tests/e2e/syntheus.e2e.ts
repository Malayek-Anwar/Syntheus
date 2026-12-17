import { spawn, type ChildProcess } from 'node:child_process'
import { createServerClient } from '@supabase/ssr'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadIsolatedE2EEnv, type E2EEnv } from '../helpers/e2e-env'
import { buildMinimalPdfBuffer } from '../helpers/pdf-fixture'

function basisVector(activeIndex: number): number[] {
  const vec = new Array<number>(384).fill(0)
  vec[activeIndex] = 1
  return vec
}

async function createAuthedClient(
  env: E2EEnv,
  email: string,
  password: string,
): Promise<{ client: SupabaseClient; cookieHeader: string }> {
  const cookieJar = new Map<string, string>()

  const client = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () =>
          Array.from(cookieJar.entries()).map(([name, value]) => ({ name, value })),
        setAll: (cookies) => {
          for (const { name, value } of cookies) {
            if (value) {
              cookieJar.set(name, value)
            } else {
              cookieJar.delete(name)
            }
          }
        },
      },
    },
  )

  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) {
    throw new Error(`Failed to sign in ${email} on Syntheus E2E: ${error.message}`)
  }

  const cookieHeader = Array.from(cookieJar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')

  return { client, cookieHeader }
}

async function waitForHttpServer(url: string, child: ChildProcess): Promise<void> {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`Next.js E2E test server exited early with code ${child.exitCode}`)
    }
    try {
      const response = await fetch(url)
      if (response.status === 200) return
    } catch {
      // Server still booting
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`Timed out waiting for E2E server at ${url}`)
}

describe('Syntheus E2E security, RLS, storage, RAG, and server routes', () => {
  const runId = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = `SyntheusE2E!${runId}`

  let env: E2EEnv
  let service: SupabaseClient
  let anon: SupabaseClient

  let adminId = ''
  let studentAId = ''
  let studentBId = ''
  let studentCId = ''

  let adminClient: SupabaseClient
  let studentAClient: SupabaseClient
  let studentBClient: SupabaseClient
  let studentCClient: SupabaseClient

  let adminCookie = ''
  let studentACookie = ''
  let studentCCookie = ''

  const createdUserIds: string[] = []
  const createdInstitutionalPaths: string[] = []
  const createdPersonalPaths: string[] = []
  let publishedDocId = ''
  let personalDocId = ''
  let conversationId = ''

  beforeAll(async () => {
    env = loadIsolatedE2EEnv()
    service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const createUser = async (email: string) => {
      const { data, error } = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      })
      if (error || !data.user) {
        throw new Error(`Failed creating E2E user ${email}: ${error?.message ?? 'unknown error'}`)
      }
      createdUserIds.push(data.user.id)
      const { error: appUserError } = await service
        .from('app_users')
        .upsert({ id: data.user.id }, { onConflict: 'id' })
      if (appUserError) {
        throw new Error(`Failed upserting app_users for ${email}: ${appUserError.message}`)
      }
      return data.user.id
    }

    const adminEmail = `e2e-admin-${runId}@syntheus.test`
    const studentAEmail = `e2e-student-a-${runId}@syntheus.test`
    const studentBEmail = `e2e-student-b-${runId}@syntheus.test`
    const studentCEmail = `e2e-student-c-${runId}@syntheus.test`

    adminId = await createUser(adminEmail)
    studentAId = await createUser(studentAEmail)
    studentBId = await createUser(studentBEmail)
    studentCId = await createUser(studentCEmail)

    const { error: adminInsertError } = await service.from('admins').insert({
      id: adminId,
      name: 'E2E Administrator',
      position: 'Dean of Academics',
      department: 'CSE',
    })
    if (adminInsertError) throw new Error(adminInsertError.message)

    const { error: studentsInsertError } = await service.from('students').insert([
      {
        id: studentAId,
        roll_number: `E2E-CSE-${runId}`,
        account_status: 'active',
        institutional_name: 'Student Alpha',
        display_name: 'Student Alpha',
        department: 'CSE',
        semester: 5,
        section: 'A',
      },
      {
        id: studentBId,
        roll_number: `E2E-ECE-${runId}`,
        account_status: 'active',
        institutional_name: 'Student Beta',
        display_name: 'Student Beta',
        department: 'ECE',
        semester: 3,
        section: 'B',
      },
      {
        id: studentCId,
        roll_number: `E2E-PEND-${runId}`,
        account_status: 'pending',
        institutional_name: 'Student Pending',
        display_name: 'Student Pending',
        department: 'CSE',
        semester: 5,
        section: 'A',
      },
    ])
    if (studentsInsertError) throw new Error(studentsInsertError.message)

    const adminAuth = await createAuthedClient(env, adminEmail, password)
    adminClient = adminAuth.client
    adminCookie = adminAuth.cookieHeader

    const studentAAuth = await createAuthedClient(env, studentAEmail, password)
    studentAClient = studentAAuth.client
    studentACookie = studentAAuth.cookieHeader

    const studentBAuth = await createAuthedClient(env, studentBEmail, password)
    studentBClient = studentBAuth.client

    const studentCAuth = await createAuthedClient(env, studentCEmail, password)
    studentCClient = studentCAuth.client
    studentCCookie = studentCAuth.cookieHeader
  })

  afterAll(async () => {
    if (!service) return

    if (conversationId) {
      await service.from('chat_conversations').delete().eq('id', conversationId)
    }
    if (personalDocId) {
      await service.from('message_sources').update({ personal_document_id: null }).eq('personal_document_id', personalDocId)
      await service.from('personal_documents').delete().eq('id', personalDocId)
    }
    if (publishedDocId) {
      await service.from('message_sources').update({ document_id: null }).eq('document_id', publishedDocId)
      await service.from('document_completions').update({ document_id: null }).eq('document_id', publishedDocId)
      await service.from('documents').delete().eq('id', publishedDocId)
    }
    if (createdInstitutionalPaths.length > 0) {
      await service.storage.from('institutional-documents').remove(createdInstitutionalPaths)
    }
    if (createdPersonalPaths.length > 0) {
      await service.storage.from('personal-documents').remove(createdPersonalPaths)
    }
    for (const userId of createdUserIds) {
      await service.from('document_completions').delete().eq('student_id', userId)
    }
    for (const userId of createdUserIds) {
      const { error: delUserError } = await service.auth.admin.deleteUser(userId)
      if (delUserError) {
        throw new Error(`Failed cleaning up E2E user ${userId}: ${delUserError.message}`)
      }
    }
  })

  it('blocks anonymous access to protected tables and RPCs', async () => {
    const chunksRes = await anon.from('document_chunks').select('id')
    expect(chunksRes.error).not.toBeNull()

    const docsRes = await anon.from('documents').select('id')
    expect(docsRes.error !== null || (docsRes.data?.length ?? 0) === 0).toBe(true)

    const studentsRes = await anon.from('students').select('id')
    expect(studentsRes.error !== null || (studentsRes.data?.length ?? 0) === 0).toBe(true)

    const instRpc = await anon.rpc('match_student_institutional_chunks', {
      query_text: 'exam',
      query_embedding: basisVector(0),
      match_count: 5,
      include_archived: false,
    })
    expect(instRpc.error).not.toBeNull()

    const persRpc = await anon.rpc('match_student_personal_chunks', {
      query_text: 'notes',
      query_embedding: basisVector(0),
      match_count: 5,
    })
    expect(persRpc.error).not.toBeNull()
  })

  it('protects student academic identity fields and prevents client self-signup inserts', async () => {
    const insertAttempt = await studentAClient.from('students').insert({
      id: studentAId,
      roll_number: 'FORGED-001',
      account_status: 'active',
    })
    expect(insertAttempt.error).not.toBeNull()

    const elevateAttempt = await studentAClient
      .from('students')
      .update({ department: 'ECE', semester: 8 })
      .eq('id', studentAId)
    expect(elevateAttempt.error).not.toBeNull()

    const pendingSelfApprove = await studentCClient
      .from('students')
      .update({ account_status: 'active' })
      .eq('id', studentCId)
    expect(pendingSelfApprove.error).not.toBeNull()

    const displayNameUpdate = await studentAClient
      .from('students')
      .update({ display_name: 'Alpha Updated' })
      .eq('id', studentAId)
      .select('display_name')
      .single()
    expect(displayNameUpdate.error).toBeNull()
    expect(displayNameUpdate.data?.display_name).toBe('Alpha Updated')
  })

  it('atomically publishes an institutional document with events + timetable and isolates non-targeted/pending students', async () => {
    const pdfPath = `e2e-${runId}.pdf`
    createdInstitutionalPaths.push(pdfPath)
    const pdfBuffer = buildMinimalPdfBuffer('E2E CSE Semester 5 Operating Systems Timetable and Fee Notice')

    const { data: procDoc, error: procError } = await adminClient
      .from('documents')
      .insert({
        title: `E2E Processing ${runId}`,
        category: 'notice',
        status: 'processing',
        storage_bucket: 'institutional-documents',
        storage_path: pdfPath,
        mime_type: 'application/pdf',
        file_size: pdfBuffer.length,
        uploaded_by: adminId,
      })
      .select('id')
      .single()

    expect(procError).toBeNull()
    expect(procDoc?.id).toBeTruthy()
    publishedDocId = procDoc!.id

    const { error: uploadError } = await adminClient.storage
      .from('institutional-documents')
      .upload(pdfPath, pdfBuffer, { contentType: 'application/pdf', upsert: false })
    expect(uploadError).toBeNull()

    const { error: chunkError } = await service.from('document_chunks').insert({
      document_id: publishedDocId,
      chunk_index: 0,
      content: 'CSE Semester 5 Section A Operating Systems exam starts on November 20 and fee clearance is mandatory.',
      embedding: basisVector(0),
      page_number: 1,
    })
    expect(chunkError).toBeNull()

    // Non-admins cannot publish
    const studentPublishAttempt = await studentAClient.rpc('publish_institutional_document', {
      p_document_id: publishedDocId,
      p_title: 'Hijacked',
      p_description: 'Should fail',
      p_category: 'notice',
      p_tracks_completion: false,
      p_target_departments: null,
      p_target_semesters: null,
      p_target_sections: null,
      p_expires_at: null,
      p_candidate_events: [],
      p_candidate_timetable: null,
      p_is_draft: false,
    })
    expect(studentPublishAttempt.error).not.toBeNull()

    const { data: publishedId, error: publishError } = await adminClient.rpc(
      'publish_institutional_document',
      {
        p_document_id: publishedDocId,
        p_title: `CSE Sem 5 OS Notice ${runId}`,
        p_description: 'Published atomically during Syntheus E2E run',
        p_category: 'schedule',
        p_tracks_completion: true,
        p_target_departments: ['CSE'],
        p_target_semesters: [5],
        p_target_sections: ['A'],
        p_expires_at: '2027-12-31T23:59:59.000Z',
        p_candidate_events: [
          {
            title: `OS Mid-Sem ${runId}`,
            event_type: 'exam',
            starts_at: '2027-02-15T09:00:00.000Z',
            ends_at: '2027-02-15T11:00:00.000Z',
            all_day: false,
          },
        ],
        p_candidate_timetable: {
          name: `CSE Sem 5 Timetable ${runId}`,
          valid_from: '2027-01-10',
          valid_until: '2027-05-30',
          entries: [
            {
              day_of_week: 1,
              start_time: '09:00:00',
              end_time: '10:00:00',
              subject: 'Operating Systems',
              room: 'CS-204',
              instructor: 'Dr. Nair',
            },
          ],
        },
        p_is_draft: false,
      },
    )
    expect(publishError).toBeNull()
    expect(publishedId).toBe(publishedDocId)

    // Student A (CSE, Sem 5, Sec A) sees document, event, timetable, and RAG match (never direct chunks)
    const aDirectChunks = await studentAClient
      .from('document_chunks')
      .select('id')
      .eq('document_id', publishedDocId)
    expect(aDirectChunks.data ?? []).toHaveLength(0)

    const aDoc = await studentAClient.from('documents').select('id, title').eq('id', publishedDocId)
    expect(aDoc.error).toBeNull()
    expect(aDoc.data).toHaveLength(1)

    const aEvents = await studentAClient
      .from('academic_events')
      .select('id, title')
      .eq('source_document_id', publishedDocId)
    expect(aEvents.data).toHaveLength(1)

    const aTimetables = await studentAClient
      .from('timetables')
      .select('id, timetable_entries(id, subject)')
      .eq('source_document_id', publishedDocId)
    expect(aTimetables.data).toHaveLength(1)
    expect(aTimetables.data?.[0]?.timetable_entries).toHaveLength(1)

    const aSigned = await studentAClient.storage
      .from('institutional-documents')
      .createSignedUrl(pdfPath, 60)
    expect(aSigned.error).toBeNull()
    expect(aSigned.data?.signedUrl).toBeTruthy()
    const pdfDownload = await fetch(aSigned.data!.signedUrl)
    expect(pdfDownload.status).toBe(200)

    const aRagHit = await studentAClient.rpc('match_student_institutional_chunks', {
      query_text: 'Operating Systems exam',
      query_embedding: basisVector(0),
      match_count: 5,
      include_archived: false,
    })
    expect(aRagHit.error).toBeNull()
    expect(aRagHit.data?.some((row: { document_id: string }) => row.document_id === publishedDocId)).toBe(true)

    // Orthogonal vector (< 0.30 similarity) with non-matching keyword must not bypass relevance gate
    const aRagMiss = await studentAClient.rpc('match_student_institutional_chunks', {
      query_text: 'unrelatedqueryxyz',
      query_embedding: basisVector(1),
      match_count: 5,
      include_archived: false,
    })
    expect(aRagMiss.error).toBeNull()
    expect(aRagMiss.data ?? []).toHaveLength(0)

    // Student B (ECE, Sem 3, Sec B) and Pending Student C cannot access document, events, timetables, storage, or RAG
    const bDoc = await studentBClient.from('documents').select('id').eq('id', publishedDocId)
    expect(bDoc.data ?? []).toHaveLength(0)
    const bEvents = await studentBClient.from('academic_events').select('id').eq('source_document_id', publishedDocId)
    expect(bEvents.data ?? []).toHaveLength(0)
    const bTimetables = await studentBClient.from('timetables').select('id').eq('source_document_id', publishedDocId)
    expect(bTimetables.data ?? []).toHaveLength(0)
    const bRag = await studentBClient.rpc('match_student_institutional_chunks', {
      query_text: 'Operating Systems exam',
      query_embedding: basisVector(0),
      match_count: 5,
      include_archived: false,
    })
    expect(bRag.data ?? []).toHaveLength(0)
    const bSigned = await studentBClient.storage
      .from('institutional-documents')
      .createSignedUrl(pdfPath, 60)
    expect(bSigned.error).not.toBeNull()

    const cDoc = await studentCClient.from('documents').select('id').eq('id', publishedDocId)
    expect(cDoc.data ?? []).toHaveLength(0)
    const cRag = await studentCClient.rpc('match_student_institutional_chunks', {
      query_text: 'Operating Systems exam',
      query_embedding: basisVector(0),
      match_count: 5,
      include_archived: false,
    })
    expect(cRag.data ?? []).toHaveLength(0)
  })

  it('enforces document_completions mark/unmark/verification RLS rules', async () => {
    const { data: created, error: insertError } = await studentAClient
      .from('document_completions')
      .insert({
        student_id: studentAId,
        document_id: publishedDocId,
        document_title: `CSE Sem 5 OS Notice ${runId}`,
      })
      .select('id')
      .single()
    expect(insertError).toBeNull()
    expect(created?.id).toBeTruthy()

    // Student A can unmark an unverified completion
    const { data: deletedRows, error: deleteError } = await studentAClient
      .from('document_completions')
      .delete()
      .eq('id', created!.id)
      .select('id')
    expect(deleteError).toBeNull()
    expect(deletedRows).toHaveLength(1)

    // Re-mark, then Admin verifies it; Student A can no longer delete verified completion
    const { data: reMarked, error: reInsertError } = await studentAClient
      .from('document_completions')
      .insert({
        student_id: studentAId,
        document_id: publishedDocId,
        document_title: `CSE Sem 5 OS Notice ${runId}`,
      })
      .select('id')
      .single()
    expect(reInsertError).toBeNull()

    const { error: verifyError } = await adminClient
      .from('document_completions')
      .update({ verified_by: adminId, verified_at: new Date().toISOString() })
      .eq('id', reMarked!.id)
    expect(verifyError).toBeNull()

    const { data: blockedDelete } = await studentAClient
      .from('document_completions')
      .delete()
      .eq('id', reMarked!.id)
      .select('id')
    expect(blockedDelete ?? []).toHaveLength(0)
  })

  it('isolates personal documents, chunks, storage, and atomic chat turns between students', async () => {
    const personalPath = `${studentAId}/e2e-personal-${runId}.pdf`
    createdPersonalPaths.push(personalPath)
    const pdfBuffer = buildMinimalPdfBuffer('Student Alpha Private OS Study Notes')

    const { data: pDoc, error: pInsertError } = await studentAClient
      .from('personal_documents')
      .insert({
        student_id: studentAId,
        title: `Alpha OS Notes ${runId}`,
        status: 'processing',
        storage_bucket: 'personal-documents',
        storage_path: personalPath,
        mime_type: 'application/pdf',
        file_size: pdfBuffer.length,
      })
      .select('id')
      .single()
    expect(pInsertError).toBeNull()
    personalDocId = pDoc!.id

    const { error: pUploadError } = await studentAClient.storage
      .from('personal-documents')
      .upload(personalPath, pdfBuffer, { contentType: 'application/pdf', upsert: false })
    expect(pUploadError).toBeNull()

    // Student cannot directly write personal_document_chunks; service role writes chunks & marks ready
    const clientChunkAttempt = await studentAClient.from('personal_document_chunks').insert({
      personal_document_id: personalDocId,
      chunk_index: 0,
      content: 'Client forged chunk',
      embedding: basisVector(2),
    })
    expect(clientChunkAttempt.error).not.toBeNull()

    const { error: sChunkError } = await service.from('personal_document_chunks').insert({
      personal_document_id: personalDocId,
      chunk_index: 0,
      content: `[Personal Document: "Alpha OS Notes ${runId}"]\nSemaphore and deadlock notes for Alpha.`,
      embedding: basisVector(2),
    })
    expect(sChunkError).toBeNull()

    const { error: readyError } = await service
      .from('personal_documents')
      .update({ status: 'ready' })
      .eq('id', personalDocId)
    expect(readyError).toBeNull()

    const aPersonalHit = await studentAClient.rpc('match_student_personal_chunks', {
      query_text: 'Semaphore deadlock',
      query_embedding: basisVector(2),
      match_count: 5,
    })
    expect(aPersonalHit.error).toBeNull()
    expect(aPersonalHit.data).toHaveLength(1)

    // Student B cannot see Student A's personal document, storage object, or chunks
    const bPersonalDocs = await studentBClient.from('personal_documents').select('id').eq('id', personalDocId)
    expect(bPersonalDocs.data ?? []).toHaveLength(0)

    const bPersonalHit = await studentBClient.rpc('match_student_personal_chunks', {
      query_text: 'Semaphore deadlock',
      query_embedding: basisVector(2),
      match_count: 5,
    })
    expect(bPersonalHit.data ?? []).toHaveLength(0)

    const bPersonalSigned = await studentBClient.storage
      .from('personal-documents')
      .createSignedUrl(personalPath, 60)
    expect(bPersonalSigned.error).not.toBeNull()

    // Atomic chat finalization + chat_messages delete policy
    const { data: conv, error: convError } = await studentAClient
      .from('chat_conversations')
      .insert({ student_id: studentAId, title: `E2E Chat ${runId}` })
      .select('id')
      .single()
    expect(convError).toBeNull()
    conversationId = conv!.id

    const { error: finError } = await studentAClient.rpc('finalize_student_chat_response', {
      p_conversation_id: conversationId,
      p_user_message_id: crypto.randomUUID(),
      p_user_content: 'When is the OS exam?',
      p_assistant_message_id: crypto.randomUUID(),
      p_content: 'Based on CSE Sem 5 OS Notice, the exam is listed in the schedule.',
      p_sources: [{ source_id: aPersonalHit.data![0].id, source_type: 'personal' }],
      p_include_archived: false,
    })
    expect(finError).toBeNull()

    const { data: aMessages } = await studentAClient
      .from('chat_messages')
      .select('id')
      .eq('conversation_id', conversationId)
    expect(aMessages).toHaveLength(2)

    const { data: bMessages } = await studentBClient
      .from('chat_messages')
      .select('id')
      .eq('conversation_id', conversationId)
    expect(bMessages ?? []).toHaveLength(0)

    const { data: cleared, error: clearErr } = await studentAClient
      .from('chat_messages')
      .delete()
      .eq('conversation_id', conversationId)
      .select('id')
    expect(clearErr).toBeNull()
    expect(cleared).toHaveLength(2)
  })

  it('serves authenticated student and admin routes cleanly via Next.js server bound to Syntheus E2E', async () => {
    const port = 3098
    const baseUrl = `http://localhost:${port}`
    const child = spawn(
      process.execPath,
      ['./node_modules/next/dist/bin/next', 'dev', '--webpack', '-p', String(port)],
      {
        cwd: process.cwd(),
        env: { ...process.env, ...env },
        stdio: 'pipe',
      },
    )

    try {
      await waitForHttpServer(`${baseUrl}/login`, child)

      // Unauthenticated boundaries
      const adminUnauth = await fetch(`${baseUrl}/admin`, { redirect: 'manual' })
      expect(adminUnauth.status).toBe(307)
      expect(adminUnauth.headers.get('location')).toContain('/login')

      const studentUnauth = await fetch(`${baseUrl}/student`, { redirect: 'manual' })
      expect(studentUnauth.status).toBe(307)
      expect(studentUnauth.headers.get('location')).toContain('/login')

      const chatUnauth = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [] }),
      })
      expect(chatUnauth.status).toBe(401)

      // Pending student intercepted to /login?pending=true without PII in query params
      const pendingStudentRoute = await fetch(`${baseUrl}/student`, {
        headers: { cookie: studentCCookie },
        redirect: 'manual',
      })
      expect(pendingStudentRoute.status).toBe(307)
      const pendingLocation = pendingStudentRoute.headers.get('location') ?? ''
      expect(pendingLocation).toContain('/login?pending=true')
      expect(pendingLocation).not.toContain('roll=')
      expect(pendingLocation).not.toContain('name=')
      expect(pendingLocation).not.toContain('dept=')

      // Admin hitting /student redirects cleanly to /admin
      const adminOnStudent = await fetch(`${baseUrl}/student`, {
        headers: { cookie: adminCookie },
        redirect: 'manual',
      })
      expect(adminOnStudent.status).toBe(307)
      expect(adminOnStudent.headers.get('location')).toContain('/admin')

      // Active student accesses student portal & is blocked from /admin
      for (const route of [
        '/student',
        '/student/notices',
        `/student/notices/${publishedDocId}`,
        '/student/attention',
        '/student/calendar',
        '/student/study',
        '/student/archive',
        '/student/my-documents',
        '/student/chat',
      ]) {
        const res = await fetch(`${baseUrl}${route}`, {
          headers: { cookie: studentACookie },
          redirect: 'manual',
        })
        expect(res.status, `Expected 200 on ${route}`).toBe(200)
      }

      const studentOnAdmin = await fetch(`${baseUrl}/admin`, {
        headers: { cookie: studentACookie },
        redirect: 'manual',
      })
      expect(studentOnAdmin.status).toBe(307)
      expect(studentOnAdmin.headers.get('location')).toContain('/unauthorized')

      // Admin accesses /admin cleanly
      const adminRoute = await fetch(`${baseUrl}/admin`, {
        headers: { cookie: adminCookie },
        redirect: 'manual',
      })
      expect(adminRoute.status).toBe(200)
    } finally {
      child.kill('SIGTERM')
    }
  })

  it('preserves historical completion titles during two-phase document hard deletion', async () => {
    const { error: disassocErr } = await adminClient
      .from('document_completions')
      .update({ document_id: null })
      .eq('document_id', publishedDocId)
    expect(disassocErr).toBeNull()

    const { error: docDelErr } = await adminClient
      .from('documents')
      .delete()
      .eq('id', publishedDocId)
    expect(docDelErr).toBeNull()

    const { error: storageDelErr } = await adminClient.storage
      .from('institutional-documents')
      .remove(createdInstitutionalPaths)
    expect(storageDelErr).toBeNull()
    createdInstitutionalPaths.length = 0
    publishedDocId = ''

    const { data: preserved } = await adminClient
      .from('document_completions')
      .select('document_id, document_title')
      .eq('student_id', studentAId)
    expect(preserved).toHaveLength(1)
    expect(preserved?.[0]?.document_id).toBeNull()
    expect(preserved?.[0]?.document_title).toContain(`CSE Sem 5 OS Notice ${runId}`)
  })
})
