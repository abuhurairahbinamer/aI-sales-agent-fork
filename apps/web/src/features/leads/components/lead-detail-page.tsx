"use client";
import { leadSubtitle } from "../display";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Ban, Check, Edit2, ExternalLink, Loader2, Mail, MessageSquareText, Send, Sparkles, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { OptionSelect } from "@/components/ui/option-select";
import { Textarea } from "@/components/ui/textarea";
import { draftEmail, fetchLead, findLeadContact, markLinkedInConnected, updateLead, type LeadInput } from "../api";
import { linkedinChatUrl, linkedinMessageUrl } from "@/features/linkedin/links";
import type { Lead, LeadCommunication, LeadStage } from "../types";
import { STAGE_META, STAGE_ORDER, canLogReplyOn, hasBeenContacted, notContactedMessage, sentChannelsOf } from "../stages";
import { LeadAvatar } from "./lead-avatar";
import { TONES } from "@/features/settings/components/settings-ui";
import { markReplySent, recordInbound } from "@/features/inbox/api";
import { useMailbox } from "@/features/mailbox/use-mailbox";
import { SendEmailDialog } from "@/features/mailbox/components/send-email-dialog";
import { IntentBadge } from "@/features/mailbox/components/intent-badge";

const STAGE_OPTIONS = STAGE_ORDER.map((value) => ({ value, ...STAGE_META[value] }));
// "Do not contact" has its own button, so it is only listed when the lead is already in that stage.
const optionsFor = (stage: LeadStage) => STAGE_OPTIONS.filter((option) => option.value !== "DO_NOT_CONTACT" || stage === "DO_NOT_CONTACT");
const messageLabel = (m: LeadCommunication) => `${m.channel === "EMAIL" ? "Email" : "LinkedIn"} · ${m.direction === "INBOUND" ? "Received" : m.status === "DRAFT" ? "Draft" : "Sent"}`;
const errorText = (e: unknown) => e instanceof Error ? e.message : "Something went wrong.";

export function LeadDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const [lead, setLead] = useState<Lead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [dncOpen, setDncOpen] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyChannel, setReplyChannel] = useState<"EMAIL" | "LINKEDIN">("LINKEDIN");
  const [replySubject, setReplySubject] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [findingContact, setFindingContact] = useState(false);
  const [markingConnected, setMarkingConnected] = useState(false);
  const [draftingChannel, setDraftingChannel] = useState<"EMAIL" | "LINKEDIN" | null>(null);
  // Mailbox automation (optional): when connected, email drafts can be approved and sent from here. The manual buttons stay.
  const { mailbox, ready: mailboxReady } = useMailbox();
  const [sendTarget, setSendTarget] = useState<LeadCommunication | null>(null);
  const afterAutoSend = async (next: LeadCommunication) => {
    setLead((current) => current ? { ...current, communications: (current.communications ?? []).map((item) => item.id === next.id ? next : item) } : current);
    try { setLead(await fetchLead(next.leadId)); } catch { /* the timeline is already updated above */ }
  };

  const onFindContact = async () => {
    if (!lead) return;
    setFindingContact(true);
    try {
      const updated = await findLeadContact(lead.id);
      setLead(updated);
      toast.success(
        updated.email
          ? `Found contact email: ${updated.email}`
          : "Searched website and web sources for contact details."
      );
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setFindingContact(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const next = await fetchLead(id); setLead(next); setNotes(next.notes ?? ""); }
    catch (e) { setError(errorText(e)); }
    finally { setLoading(false); }
  }, [id]);
  // Show the spinner as soon as another lead is opened (adjusting state while rendering, not inside an effect).
  const [loadedId, setLoadedId] = useState(id);
  if (loadedId !== id) { setLoadedId(id); setLoading(true); setError(""); }
  useEffect(() => {
    let current = true;
    (async () => {
      try { const next = await fetchLead(id); if (current) { setLead(next); setNotes(next.notes ?? ""); } }
      catch (e) { if (current) setError(errorText(e)); }
      finally { if (current) setLoading(false); }
    })();
    return () => { current = false; };
  }, [id]);

  const update = async (patch: Parameters<typeof updateLead>[1]) => {
    if (!lead) return;
    setBusy(true);
    try { setLead(await updateLead(lead.id, patch)); toast.success("Lead updated."); }
    catch (e) { toast.error(errorText(e)); }
    finally { setBusy(false); }
  };
  const selectStage = (nextStage: LeadStage) => {
    if (nextStage === "DO_NOT_CONTACT" && lead?.stage !== "DO_NOT_CONTACT") { setDncOpen(true); return; }
    if (lead) void update({ name: lead.name, stage: nextStage });
  };
  const saveContact = async (input: LeadInput) => {
    if (!lead) return;
    setBusy(true);
    try { setLead(await updateLead(lead.id, input)); setEditOpen(false); toast.success("Contact details updated."); }
    catch (e) { toast.error(errorText(e)); }
    finally { setBusy(false); }
  };
  const makeDraft = async (channel: "EMAIL" | "LINKEDIN" = "EMAIL") => {
    if (!lead) return;
    setBusy(true); setDraftingChannel(channel);
    try { const draft = await draftEmail(lead.id, undefined, channel); setLead((current) => current ? { ...current, communications: [draft, ...(current.communications ?? [])] } : current); toast.success(channel === "LINKEDIN" ? "LinkedIn message ready for your review." : "Email draft ready for your review."); }
    catch (e) { toast.error(errorText(e)); }
    finally { setBusy(false); setDraftingChannel(null); }
  };
  const markConnected = async () => {
    if (!lead) return;
    setMarkingConnected(true);
    try {
      const updated = await markLinkedInConnected(lead.id);
      setLead((current) => current ? { ...current, ...updated, communications: current.communications } : updated);
      toast.success(`${lead.name} marked as connected. You can draft your message now.`);
    } catch (e) { toast.error(errorText(e)); }
    finally { setMarkingConnected(false); }
  };
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success("Copied. Paste the message into your email or LinkedIn."); }
    catch { toast.error("Could not copy. Select the message and copy it manually."); }
  };
  const sent = async (message: LeadCommunication) => {
    try {
      const next = await markReplySent(message.id);
      setLead((current) => current ? { ...current, communications: (current.communications ?? []).map((item) => item.id === next.id ? next : item) } : current);
      try { setLead(await fetchLead(message.leadId)); } catch { /* the timeline is already updated above */ }
      toast.success("Marked as sent. The lead is now Contacted.");
    } catch (e) { toast.error(errorText(e)); }
  };
  const savePersonReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!lead || !replyBody.trim()) return;
    setReplyBusy(true);
    try {
      const message = await recordInbound({ leadId: lead.id, channel: replyChannel, subject: replyChannel === "EMAIL" ? replySubject.trim() || undefined : undefined, body: replyBody.trim() });
      setLead((current) => current ? { ...current, communications: [message, ...(current.communications ?? [])] } : current);
      setReplyOpen(false); setReplyBody(""); setReplySubject("");
      toast.success(`Reply added to ${lead.name}’s conversation.`);
    } catch (e) { toast.error(errorText(e)); }
    finally { setReplyBusy(false); }
  };
  const personEmailUrl = lead?.email ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(lead.email)}` : "https://mail.google.com/mail/?view=cm&fs=1";

  const moveToDoNotContact = async () => {
    if (!lead) return;
    setBusy(true);
    try {
      setLead(await updateLead(lead.id, { stage: "DO_NOT_CONTACT" }));
      setDncOpen(false);
      toast.success(`${lead.name} moved to Do not contact.`);
    } catch (e) { toast.error(errorText(e)); }
    finally { setBusy(false); }
  };

  if (loading) return <main className="flex min-h-[60vh] items-center justify-center"><Loader2 className="size-6 animate-spin text-primary"/></main>;
  if (error || !lead) return <main className="mx-auto max-w-5xl p-6"><Button variant="ghost" onClick={() => router.push("/leads")}><ArrowLeft/> Leads</Button><p className="mt-8 text-center">{error || "Lead not found"}</p><div className="mt-3 text-center"><Button variant="outline" onClick={() => void load()}>Retry</Button></div></main>;

  const messages = lead.communications ?? [];
  const linkedinConnected = lead.stage !== "NEW" || !!lead.linkedinConnectedAt;
  const linkedinAvailable = !!lead.linkedinUrl && !lead.linkedinUrl.includes("/search/");
  const replyAllowed = canLogReplyOn(lead.stage, sentChannelsOf(messages), replyChannel);
  const latestDrafts = messages.filter((item) => item.direction === "OUTBOUND" && item.status === "DRAFT");
  return <main className="mx-auto w-full max-w-[1400px] space-y-6 p-4 sm:p-6 lg:p-8">
    <div className="flex flex-wrap items-center justify-between gap-3"><Button variant="ghost" onClick={() => router.push("/leads")}><ArrowLeft/> Leads</Button><div className="flex flex-wrap gap-2 max-sm:w-full max-sm:justify-end"><Button variant="outline" className={TONES.primary.btn} onClick={() => setEditOpen(true)}><Edit2/> Edit</Button><Button variant="outline" className={TONES.success.btn} disabled={findingContact || busy} onClick={() => void onFindContact()}>{findingContact ? <Loader2 className="animate-spin" /> : <Sparkles />} Find Contact</Button>{linkedinAvailable ? <a className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium transition-all ${TONES.warning.btn}`} href={lead.linkedinUrl!} target="_blank" rel="noreferrer"><ExternalLink/> LinkedIn profile</a> : <span className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-sm text-muted-foreground">No LinkedIn available</span>}{lead.stage !== "DO_NOT_CONTACT" && <Button variant="outline" className={TONES.destructive.btn} onClick={() => setDncOpen(true)}><Ban/> Do not contact</Button>}</div></div>
    <section className="rounded-xl border border-border bg-card p-5 transition-colors duration-200 hover:border-primary/30 md:p-7">
      <div className="flex flex-wrap items-start justify-between gap-5"><div className="flex items-start gap-4"><LeadAvatar name={lead.name} id={lead.id} size="lg"/><div className="min-w-0"><p className="text-sm text-primary">{lead.source || "CRM lead"}</p><h1 className="mt-1 text-2xl font-semibold [overflow-wrap:anywhere] sm:text-3xl">{lead.name}</h1><p className="mt-1 text-muted-foreground">{leadSubtitle(lead)}</p></div></div><label className="grid gap-2 text-xs text-muted-foreground max-sm:w-full max-sm:grid-cols-[1fr_auto] max-sm:items-center">Pipeline stage<OptionSelect variant="pill" className="h-9 min-w-44 text-sm" value={lead.stage} options={optionsFor(lead.stage)} disabled={busy} onValueChange={(next) => selectStage(next as LeadStage)} aria-label="Pipeline stage"/></label></div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Detail label="Email" value={lead.email ?? (lead.websiteUrl ? "Check website" : "Not added")} href={lead.email ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(lead.email)}` : (lead.websiteUrl ?? undefined)}/><Detail label="Company website" value={lead.websiteUrl} href={lead.websiteUrl ?? undefined}/><Detail label="LinkedIn" value={linkedinAvailable ? "Open profile" : "No LinkedIn available"} href={linkedinAvailable ? lead.linkedinUrl! : undefined}/></div>
    </section>

    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,.8fr)]">
      <section className="rounded-xl border border-border bg-card p-5 transition-all duration-200 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5"><div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Contact notes</h2><p className="mt-1 text-sm text-muted-foreground">Keep context for whichever channel you use next.</p></div><Button size="sm" variant="outline" disabled={busy || notes === (lead.notes ?? "")} onClick={() => void update({ name: lead.name, notes })}>{busy && <Loader2 className="animate-spin"/>}Save notes</Button></div><Textarea className="mt-4 min-h-32" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What matters to this person? What did they reply?"/></section>
      <div className="grid content-start gap-6">{lead.email && <section className="rounded-xl border border-primary/30 bg-primary-soft/60 p-5 transition-all duration-200 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5"><div className="flex items-center gap-2"><Sparkles className="size-4 text-primary"/><h2 className="text-lg font-semibold">Email outreach</h2></div><p className="mt-1 text-sm text-muted-foreground">{mailboxReady ? "Generate a grounded draft, review it, then approve it. The app sends it from your connected mailbox and picks up the reply for you." : "Generate a grounded draft, review it, then open your email app and send it yourself."}</p><Button className="mt-4" disabled={busy || lead.stage === "DO_NOT_CONTACT"} onClick={() => void makeDraft("EMAIL")}>{draftingChannel === "EMAIL" ? <Loader2 className="animate-spin"/> : <Mail/>}Draft email</Button></section>}{lead.linkedinUrl && <section className="rounded-xl border border-warning/30 bg-warning-soft/40 p-5"><div className="flex items-center gap-2"><ExternalLink className="size-4 text-primary"/><h2 className="text-lg font-semibold">LinkedIn outreach</h2></div>{!linkedinConnected ? <><p className="mt-1 text-sm text-muted-foreground">LinkedIn only lets you message connections. Send a connection request first, mark them as connected once they accept, then draft your message.</p><div className="mt-4 flex flex-wrap gap-2"><a href={lead.linkedinUrl} target="_blank" rel="noreferrer" className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium transition-all ${TONES.warning.btn}`}><ExternalLink className="size-4"/>1. Connect on LinkedIn</a><Button variant="outline" disabled={markingConnected || lead.stage === "DO_NOT_CONTACT"} onClick={() => void markConnected()}>{markingConnected ? <Loader2 className="animate-spin"/> : <Check/>}2. Mark as connected</Button></div><p className="mt-2 text-xs text-muted-foreground">On their profile click Connect (add a note if you like). Come back and click “Mark as connected” after they accept.</p></> : <><p className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-success/30 bg-success-soft px-2 py-0.5 text-xs font-medium text-success"><Check className="size-3.5"/>Connected on LinkedIn</p><p className="mt-2 text-sm text-muted-foreground">Draft a short first message. It is copied and LinkedIn messaging opens so you can paste and send it, then click “I sent this”.</p><Button className="mt-4" variant="outline" disabled={busy || lead.stage === "DO_NOT_CONTACT"} onClick={() => void makeDraft("LINKEDIN")}>{draftingChannel === "LINKEDIN" ? <Loader2 className="animate-spin"/> : <MessageSquareText/>}Draft LinkedIn message</Button></>}</section>}{!lead.email && !lead.linkedinUrl && <section className="rounded-xl border border-dashed border-border bg-card p-5"><h2 className="text-lg font-semibold">No way to contact yet</h2><p className="mt-1 text-sm text-muted-foreground">This lead has no email or LinkedIn link. Use Find Contact or Edit to add one, and the matching outreach will appear here.</p></section>}</div>
    </div>

    {latestDrafts.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">Drafts to review</h2>{latestDrafts.map((draft) => <article key={draft.id} className="rounded-xl border border-border bg-card p-5 transition-all duration-200 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="inline-flex rounded-md border border-primary/30 bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">{draft.channel === "LINKEDIN" ? "LINKEDIN DRAFT" : "EMAIL DRAFT"}</p>{draft.channel === "EMAIL" && <h3 className="mt-1 font-semibold">{draft.subject || "No subject"}</h3>}</div><Button size="sm" variant="outline" onClick={() => void copy(`${draft.subject ? `${draft.subject}\n\n` : ""}${draft.body}`)}>Copy draft</Button></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6">{draft.body}</p><div className="mt-4 flex flex-wrap gap-2">{draft.channel === "LINKEDIN" ? (lead.linkedinUrl && <a className="inline-flex h-8 items-center gap-2 rounded-lg bg-primary px-3 text-sm text-primary-foreground transition-all hover:bg-primary/85 hover:shadow-md" href={linkedinMessageUrl(lead.linkedinUrl) ?? "https://www.linkedin.com/messaging/"} target="_blank" rel="noreferrer" onClick={() => void copy(draft.body)}><ExternalLink className="size-4"/>Copy & open LinkedIn messaging</a>) : lead.email && <a className="inline-flex h-8 items-center gap-2 rounded-lg bg-primary px-3 text-sm text-primary-foreground transition-all hover:bg-primary/85 hover:shadow-md" href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(lead.email)}&su=${encodeURIComponent(draft.subject ?? "")}&body=${encodeURIComponent(draft.body)}`} target="_blank" rel="noreferrer"><Mail className="size-4"/>Open email draft</a>}{draft.channel === "EMAIL" && mailboxReady && lead.email && lead.stage !== "DO_NOT_CONTACT" && <Button size="sm" onClick={() => setSendTarget(draft)}><Send/>Approve & send</Button>}<Button size="sm" variant="outline" onClick={() => void sent(draft)}>I sent this</Button></div></article>)}</section>}

    <section className="rounded-xl border border-border bg-card transition-all duration-200 hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5"><div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-5"><div><h2 className="text-lg font-semibold">Activity and conversation</h2><p className="mt-1 text-sm text-muted-foreground">Messages you log here stay in {lead.name}’s conversation. {mailboxReady ? "Replies to emails sent from the connected mailbox appear here automatically." : "External accounts are not synced automatically."}</p></div><Button size="sm" disabled={!hasBeenContacted(lead.stage)} title={hasBeenContacted(lead.stage) ? undefined : "Contact this lead first"} onClick={() => { setReplyChannel(lead.linkedinUrl ? "LINKEDIN" : "EMAIL"); setReplyOpen(true); }}><Plus/> Log next reply</Button></div>{messages.length ? <div className="divide-y divide-border">{messages.map((message) => <article key={message.id} className="p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-sm font-medium"><MessageSquareText className="size-4 text-primary"/>{messageLabel(message)}{message.direction === "INBOUND" && <IntentBadge intent={message.intent}/>}</div><time className="text-xs text-muted-foreground">{new Date(message.occurredAt).toLocaleString()}</time></div>{message.subject && <h3 className="mt-2 font-medium">{message.subject}</h3>}<p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{message.body}</p></article>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">{hasBeenContacted(lead.stage) ? "No messages recorded yet. Log a reply here to start this person’s conversation." : `You haven’t contacted ${lead.name} yet. Draft an email or LinkedIn message above, send it yourself, then click “I sent this”. After that you can log their reply.`}</p>}</section>
    <Dialog open={replyOpen} onOpenChange={(open) => { if (!replyBusy) setReplyOpen(open); }}><DialogContent className="sm:max-w-lg"><form className="grid gap-4" onSubmit={savePersonReply}><DialogHeader><DialogTitle>Log a reply from {lead.name}</DialogTitle><DialogDescription>Open this person’s inbox in a new tab, copy their latest reply, then return here and paste it below. It will be added to this person’s conversation.</DialogDescription></DialogHeader><label className="grid gap-1.5 text-sm"><span className="text-muted-foreground">Channel</span><OptionSelect value={replyChannel} onValueChange={(value) => setReplyChannel(value as "EMAIL" | "LINKEDIN")} aria-label="Reply channel" options={[{ value: "LINKEDIN", label: "LinkedIn" }, { value: "EMAIL", label: "Email" }]}/></label>{replyChannel === "LINKEDIN" ? <div className="rounded-lg border border-border bg-background p-3"><p className="text-sm text-muted-foreground">Open {lead.name}’s LinkedIn chat in a new tab, copy their reply, then return here and paste it below.</p><a href={linkedinChatUrl(lead.linkedinUrl)} target="_blank" rel="noreferrer" className={`mt-2 inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-sm font-medium ${TONES.warning.btn}`}><ExternalLink className="size-4"/>Open {lead.name}’s LinkedIn chat</a></div> : <div className="rounded-lg border border-border bg-background p-3"><p className="text-sm text-muted-foreground">Open the email conversation, copy their reply, then return here and paste it below.</p><a href={personEmailUrl} target="_blank" rel="noreferrer" className={`mt-2 inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-sm font-medium ${TONES.success.btn}`}><ExternalLink className="size-4"/>{lead.email ? `Compose email to ${lead.name} in Gmail` : "Open Gmail inbox"}</a></div>}{replyChannel === "EMAIL" && <label className="grid gap-1.5 text-sm"><span className="text-muted-foreground">Subject (optional)</span><Input value={replySubject} onChange={(e) => setReplySubject(e.target.value)} placeholder="Email subject"/></label>}{!replyAllowed && <div className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm"><p className="font-medium text-foreground">{notContactedMessage(lead.name, replyChannel).title}</p><p className="mt-1 text-muted-foreground">Draft and send it from the Email or LinkedIn outreach section on this page first, then log their reply.</p></div>}<label className="grid gap-1.5 text-sm"><span className="text-muted-foreground">Their reply</span><Textarea required rows={6} value={replyBody} onChange={(e) => setReplyBody(e.target.value)} placeholder="Paste their reply here"/></label><DialogFooter><Button type="button" variant="ghost" disabled={replyBusy} onClick={() => setReplyOpen(false)}>Cancel</Button><Button type="submit" disabled={replyBusy || !replyBody.trim() || !replyAllowed}>{replyBusy && <Loader2 className="animate-spin"/>}Save reply</Button></DialogFooter></form></DialogContent></Dialog>
    <EditLeadDialog key={`${lead.id}-${lead.updatedAt}`} open={editOpen} lead={lead} busy={busy} onClose={() => setEditOpen(false)} onSave={saveContact}/>
    <SendEmailDialog draft={sendTarget} leadName={lead.name} leadEmail={lead.email} testRedirectTo={mailbox?.testRedirectTo} onClose={() => setSendTarget(null)} onSent={(next) => void afterAutoSend(next)}/>
    <Dialog open={dncOpen} onOpenChange={setDncOpen}><DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Move {lead.name} to Do not contact?</DialogTitle><DialogDescription>This keeps the lead in your pipeline, and prevents AI email drafts.</DialogDescription></DialogHeader><DialogFooter><Button variant="ghost" disabled={busy} onClick={() => setDncOpen(false)}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={() => void moveToDoNotContact()}>{busy && <Loader2 className="animate-spin"/>}Move to Do not contact</Button></DialogFooter></DialogContent></Dialog>
  </main>;
}

function Detail({ label, value, href }: { label: string; value: string | null; href?: string }) { return <div className="rounded-lg border border-border bg-background p-3 transition-colors hover:border-primary/40"><p className="text-xs text-muted-foreground">{label}</p>{href ? <a className="mt-1 block truncate text-sm font-medium text-primary hover:underline" href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer">{value}</a> : <p className="mt-1 truncate text-sm font-medium">{value || "Not added"}</p>}</div>; }

function EditLeadDialog({ open, lead, busy, onClose, onSave }: { open: boolean; lead: Lead; busy: boolean; onClose: () => void; onSave: (input: LeadInput) => Promise<void> }) {
  const [name, setName] = useState(lead.name); const [email, setEmail] = useState(lead.email ?? ""); const [jobTitle, setJobTitle] = useState(lead.jobTitle ?? ""); const [company, setCompany] = useState(lead.company ?? ""); const [linkedinUrl, setLinkedinUrl] = useState(lead.linkedinUrl ?? ""); const [websiteUrl, setWebsiteUrl] = useState(lead.websiteUrl ?? "");
  // Reload the form from the lead whenever the dialog opens or the lead changes (adjusting state while rendering, not inside an effect).
  const [syncedOpen, setSyncedOpen] = useState(open); const [syncedLead, setSyncedLead] = useState(lead);
  if (syncedOpen !== open || syncedLead !== lead) {
    setSyncedOpen(open); setSyncedLead(lead);
    if (open) { setName(lead.name); setEmail(lead.email ?? ""); setJobTitle(lead.jobTitle ?? ""); setCompany(lead.company ?? ""); setLinkedinUrl(lead.linkedinUrl ?? ""); setWebsiteUrl(lead.websiteUrl ?? ""); }
  }
  return <Dialog open={open} onOpenChange={(value) => !value && onClose()}><DialogContent className="sm:max-w-xl"><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void onSave({ name, email, jobTitle, company, linkedinUrl, websiteUrl }); }}><DialogHeader><DialogTitle>Edit contact</DialogTitle><DialogDescription>Update the shared CRM contact used for email and LinkedIn outreach.</DialogDescription></DialogHeader><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1.5 text-sm"><span className="text-muted-foreground">Name *</span><Input required value={name} onChange={(e) => setName(e.target.value)}/></label><label className="grid gap-1.5 text-sm"><span className="text-muted-foreground">Work email</span><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)}/></label><label className="grid gap-1.5 text-sm"><span className="text-muted-foreground">Job title</span><Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)}/></label><label className="grid gap-1.5 text-sm"><span className="text-muted-foreground">Company</span><Input value={company} onChange={(e) => setCompany(e.target.value)}/></label><label className="grid gap-1.5 text-sm"><span className="text-muted-foreground">LinkedIn URL</span><Input type="url" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)}/></label><label className="grid gap-1.5 text-sm"><span className="text-muted-foreground">Company website</span><Input type="url" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)}/></label></div><DialogFooter><Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy || !name.trim()}>{busy && <Loader2 className="animate-spin"/>}Save contact</Button></DialogFooter></form></DialogContent></Dialog>;
}
