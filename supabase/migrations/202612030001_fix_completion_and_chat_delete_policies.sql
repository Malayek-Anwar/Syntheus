-- Phase A hygiene: allow active students to delete their own unverified document completions
-- and allow conversation owners to delete chat messages in their own conversations.

grant delete on public.document_completions to authenticated;
grant delete on public.chat_messages to authenticated;

drop policy if exists "document_completions_delete" on public.document_completions;
create policy "document_completions_delete"
on public.document_completions
for delete
to authenticated
using (
  (select private.is_admin())
  or (
    (select private.is_active_student())
    and (select auth.uid()) = student_id
    and verified_by is null
    and verified_at is null
  )
);

drop policy if exists "chat_messages_delete_owner" on public.chat_messages;
create policy "chat_messages_delete_owner"
on public.chat_messages
for delete
to authenticated
using (
  exists (
    select 1
    from public.chat_conversations c
    where c.id = chat_messages.conversation_id
      and c.student_id = (select auth.uid())
  )
);
