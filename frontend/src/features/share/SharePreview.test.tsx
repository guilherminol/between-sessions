import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as aiApi from '@/features/ai/api';
import type { AiStatus } from '@/features/ai/api';
import { getAiConsentState, resetAiConsentForTests } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';

import * as shareApi from './api';
import type { ShareCreated, ShareDocument, SharePayload } from './api';
import * as shareText from './shareText';
import { SharePreview } from './SharePreview';

const copy = strings.share;

/** `GET /api/ai/status`: Groq, external with ZDR; consent given or not yet. */
const STATUS: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};
const NOT_GIVEN: AiStatus = { ...STATUS, consent: { given: false, at: null } };

const PAYLOAD: SharePayload = { note_ids: [11, 21], include_commitments: false };

/** `POST /api/shares/preview` over PAYLOAD: the therapist's document, without ids. */
const DOCUMENT: ShareDocument = {
  title: 'Resumo para a sessão',
  subtitle: 'Resumo pré-sessão · 26 de dez.',
  label: '',
  intro: '',
  notes: [
    {
      title: 'Cena de série disparou busca por certeza',
      body: 'então tava vendo uma série ontem né e fiquei pensando poxa eu nunca consigo agir assim',
      date: '26 de dez.',
      tags: ['Ansiedade', 'Trabalho'],
    },
    {
      title: 'Sono ruim depois de ver notícias',
      body: 'Três noites seguidas dormi mal depois do jornal da noite.',
      date: '9 de dez.',
      tags: ['Sono', 'Saúde'],
    },
  ],
  commitments: [
    'Pausar antes de responder no trabalho',
    'Uma caminhada por lazer, sem meta',
    'Dizer não a uma tarefa extra',
  ],
  text: 'Resumo para a sessão\nDe Anônimo\n\nCena de série disparou busca por certeza\n…',
};

/** The fake provider's canned opening (plan 05-02): two first-person lines. */
const OPENING =
  'Essa semana pensei em Ansiedade e Trabalho e Sono.\nQuero levar isso para a sessão.';

const getAiStatus = () => vi.mocked(aiApi.getAiStatus);
const previewShare = () => vi.mocked(shareApi.previewShare);
const synthesizeOpening = () => vi.mocked(shareApi.synthesizeOpening);
/** What `synthesizeOpening` resolves to: `{ ok: true, value } | { ok: false, reason }`. */
type OpeningOutcome = Awaited<ReturnType<typeof shareApi.synthesizeOpening>>;

/** Makes the store know the consent record (the way `refresh()` does on a mounted AI surface). */
async function knowConsent(status: AiStatus): Promise<void> {
  getAiStatus().mockResolvedValue(status);
  await getAiConsentState().refresh();
}

const article = (): HTMLElement => screen.getByRole('article', { name: copy.previewAria });
/** The note titles of the document, in order (the level-4 headings of the `.doc__note` blocks). */
const noteTitles = (doc: HTMLElement): Array<string | null> =>
  Array.from(doc.querySelectorAll('.doc__note-title')).map((heading) => heading.textContent);
const introField = (): HTMLElement => screen.getByRole('textbox', { name: copy.introLabel });
const aliasField = (): HTMLElement => screen.getByRole('textbox', { name: copy.labelField });
const openingButton = (): HTMLElement =>
  screen.getByRole('button', { name: new RegExp(copy.opening) });
const radio = (name: string): HTMLElement => screen.getByRole('radio', { name });

function renderPreview(payload: SharePayload = PAYLOAD, doc: ShareDocument = DOCUMENT) {
  previewShare().mockResolvedValue(doc);
  const onEditSelection = vi.fn();
  const utils = render(<SharePreview payload={payload} onEditSelection={onEditSelection} />);
  return { ...utils, onEditSelection };
}

describe('SharePreview (step 2)', () => {
  beforeEach(async () => {
    vi.spyOn(shareApi, 'previewShare').mockResolvedValue(DOCUMENT);
    vi.spyOn(shareApi, 'synthesizeOpening').mockResolvedValue({
      ok: true,
      value: { opening: OPENING },
    });
    vi.spyOn(shareApi, 'createShare');
    vi.spyOn(shareApi, 'revokeShare').mockResolvedValue(undefined);
    vi.spyOn(shareText, 'copyToClipboard').mockResolvedValue(true);
    // Phase 4: consent is given by default, so the ✦ button is enabled and no gate opens
    resetAiConsentForTests();
    vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(STATUS);
    vi.spyOn(aiApi, 'giveAiConsent').mockResolvedValue(undefined);
    await knowConsent(STATUS);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('fetches the preview with the payload and renders the document itself: eyebrow, title, anonymous byline, the notes in order, no commitments unless included', async () => {
    renderPreview();
    const doc = await screen.findByRole('article', { name: copy.previewAria });
    expect(previewShare()).toHaveBeenCalledTimes(1);
    expect(previewShare()).toHaveBeenCalledWith(PAYLOAD);
    expect(within(doc).getByText('Resumo pré-sessão · 26 de dez.')).toHaveClass('doc__eyebrow');
    expect(
      within(doc).getByRole('heading', { level: 3, name: 'Resumo para a sessão' }),
    ).toHaveClass('doc__title');
    expect(within(doc).getByText('De Anônimo · 2 notas')).toHaveClass('doc__by');
    expect(noteTitles(doc)).toEqual([
      'Cena de série disparou busca por certeza',
      'Sono ruim depois de ver notícias',
    ]);
    expect(within(doc).getByText('26 de dez. · Ansiedade, Trabalho')).toHaveClass('doc__date');
    expect(within(doc).getByText('9 de dez. · Sono, Saúde')).toBeInTheDocument();
    expect(
      within(doc).getByText('Três noites seguidas dormi mal depois do jornal da noite.'),
    ).toHaveClass('doc__body');
    expect(within(doc).queryByText(copy.commitmentsHeading)).toBeNull();
    expect(synthesizeOpening()).not.toHaveBeenCalled(); // nothing is synthesized before a tap
  });

  it('shows the loading line until the document arrives', () => {
    previewShare().mockReturnValue(new Promise(() => undefined));
    renderPreview();
    expect(screen.getByRole('status')).toHaveTextContent(strings.common.loading);
    expect(screen.queryByRole('article', { name: copy.previewAria })).toBeNull();
    expect(screen.getByRole('button', { name: copy.editSelection })).toBeInTheDocument();
  });

  it('shows Combinados da semana as a list only when the payload includes the commitments', async () => {
    renderPreview({ ...PAYLOAD, include_commitments: true });
    const doc = await screen.findByRole('article', { name: copy.previewAria });
    const list = within(doc).getByRole('list', { name: copy.commitmentsHeading });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(DOCUMENT.commitments);
  });

  it('renders the opening note as an empty, editable serif textarea (≤ 600 chars) and never touches the notes', async () => {
    renderPreview();
    await screen.findByRole('article', { name: copy.previewAria });
    const field = introField();
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('maxlength', '600');
    expect(field).toHaveAttribute('placeholder', copy.introPlaceholder);
    expect(field).toHaveClass('doc__intro-input');
    await userEvent.type(field, 'Hoje acordei mais leve.');
    expect(field).toHaveValue('Hoje acordei mais leve.');
    expect(within(article()).getByText('9 de dez. · Sono, Saúde')).toBeInTheDocument();
    expect(noteTitles(article())).toHaveLength(2);
  });

  it('typing an alias changes the byline as it is typed and back to Anônimo when emptied; the field is capped at 40 and described by the hint', async () => {
    renderPreview();
    await screen.findByRole('article', { name: copy.previewAria });
    const field = aliasField();
    expect(field).toHaveAttribute('maxlength', '40');
    expect(field).toHaveAttribute('autocomplete', 'off');
    expect(field).toHaveAccessibleDescription(copy.labelHint);
    expect(field).toHaveAttribute('placeholder', copy.labelPlaceholder);
    await userEvent.type(field, 'Gui');
    expect(within(article()).getByText('De Gui · 2 notas')).toBeInTheDocument();
    await userEvent.clear(field);
    expect(within(article()).getByText('De Anônimo · 2 notas')).toBeInTheDocument();
  });

  it('✦ Sintetizar abertura: the request carries the selected ids and the commitments flag, busy reads Sintetizando… with aria-busy, and the 2-line opening fills the textarea, editable, with the notes unchanged', async () => {
    let answer!: (outcome: OpeningOutcome) => void;
    synthesizeOpening().mockReturnValue(
      new Promise<OpeningOutcome>((resolve) => {
        answer = resolve;
      }),
    );
    renderPreview({ ...PAYLOAD, include_commitments: true });
    await screen.findByRole('article', { name: copy.previewAria });
    const button = openingButton();
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleDescription(copy.openingHint);
    await userEvent.click(button);
    expect(synthesizeOpening()).toHaveBeenCalledTimes(1);
    expect(synthesizeOpening()).toHaveBeenCalledWith([11, 21], true);
    const busy = screen.getByRole('button', { name: copy.openingBusy });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toBeDisabled();
    expect(introField()).toHaveValue('');
    await act(async () => {
      answer({ ok: true, value: { opening: OPENING } });
    });
    await waitFor(() => expect(introField()).toHaveValue(OPENING));
    expect(OPENING.split('\n')).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(noteTitles(article())).toEqual([
      'Cena de série disparou busca por certeza',
      'Sono ruim depois de ver notícias',
    ]);
    // editable afterwards: the opening is a draft, not a locked result
    await userEvent.type(introField(), ' Obrigado.');
    expect(introField()).toHaveValue(`${OPENING} Obrigado.`);
    expect(screen.getByRole('button', { name: copy.opening })).toBeEnabled();
  });

  it('{crisis: true}: the CVV block replaces the result and no opening is written; the document stays usable', async () => {
    synthesizeOpening().mockResolvedValue({ ok: false, reason: 'crisis' });
    renderPreview();
    await screen.findByRole('article', { name: copy.previewAria });
    await userEvent.click(openingButton());
    const crisis = await within(article()).findByRole('region', { name: strings.ai.crisis.title });
    expect(within(crisis).getByRole('link', { name: strings.ai.crisis.phone })).toHaveAttribute(
      'href',
      strings.ai.crisis.phoneHref,
    );
    expect(introField()).toHaveValue('');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(article()).getByText('De Anônimo · 2 notas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.editSelection })).toBeEnabled();
  });

  it.each([
    ['refused', strings.ai.status.refused],
    ['error', strings.ai.status.error],
  ])(
    'a %s answer shows the role=alert sentence and leaves the opening note untouched',
    async (reason, text) => {
      synthesizeOpening().mockResolvedValue({ ok: false, reason: reason as 'refused' | 'error' });
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      await userEvent.click(openingButton());
      expect(await screen.findByRole('alert')).toHaveTextContent(text);
      expect(introField()).toHaveValue('');
      expect(screen.getByRole('button', { name: copy.opening })).toBeEnabled();
    },
  );

  it('says nothing more when the consent was declined on the 403 path inside the request', async () => {
    synthesizeOpening().mockResolvedValue({ ok: false, reason: 'consent' });
    renderPreview();
    await screen.findByRole('article', { name: copy.previewAria });
    await userEvent.click(openingButton());
    await waitFor(() => expect(openingButton()).toBeEnabled());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(introField()).toHaveValue('');
  });

  it('with consent declined the ✦ button is disabled with the Ajustes hint, and a tap calls nothing', async () => {
    await knowConsent(NOT_GIVEN);
    getAiStatus().mockClear();
    renderPreview();
    await screen.findByRole('article', { name: copy.previewAria });
    expect(openingButton()).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.consentRequired);
    expect(openingButton()).toHaveAccessibleDescription(
      `${copy.openingHint} ${strings.ai.status.consentRequired}`,
    );
    await userEvent.click(openingButton());
    expect(synthesizeOpening()).not.toHaveBeenCalled();
    expect(getAiStatus()).not.toHaveBeenCalled();
  });

  it('mounts the consent gate: with the consent unknown the gate opens once, and only after Entendi e autorizo the request runs once', async () => {
    resetAiConsentForTests(); // consent unknown: ensure() has to look it up before any request
    getAiStatus().mockResolvedValueOnce(NOT_GIVEN).mockResolvedValue(STATUS);
    renderPreview();
    await screen.findByRole('article', { name: copy.previewAria });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await userEvent.click(openingButton());
    const gate = await screen.findByRole('alertdialog', { name: strings.ai.consent.title });
    expect(synthesizeOpening()).not.toHaveBeenCalled(); // never before the gate
    await userEvent.click(within(gate).getByRole('button', { name: strings.ai.consent.accept }));
    await waitFor(() => expect(introField()).toHaveValue(OPENING));
    expect(aiApi.giveAiConsent).toHaveBeenCalledTimes(1);
    expect(synthesizeOpening()).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('Agora não on the gate closes it without a request and leaves the ✦ button disabled with the hint', async () => {
    resetAiConsentForTests();
    getAiStatus().mockResolvedValue(NOT_GIVEN);
    renderPreview();
    await screen.findByRole('article', { name: copy.previewAria });
    await userEvent.click(openingButton());
    const gate = await screen.findByRole('alertdialog', { name: strings.ai.consent.title });
    await userEvent.click(within(gate).getByRole('button', { name: strings.ai.consent.decline }));
    await waitFor(() => expect(openingButton()).toBeDisabled());
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(strings.ai.status.consentRequired);
    expect(synthesizeOpening()).not.toHaveBeenCalled();
    expect(introField()).toHaveValue('');
  });

  it('a failed preview shows status.loadError with Tentar de novo, and the retry fetches it again', async () => {
    previewShare().mockRejectedValueOnce(new Error('network error'));
    renderPreview();
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.status.loadError);
    expect(screen.queryByRole('article', { name: copy.previewAria })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: strings.common.retry }));
    expect(await screen.findByRole('article', { name: copy.previewAria })).toBeInTheDocument();
    expect(previewShare()).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Editar seleção reports the live alias and opening note; the next payload fetches the preview again and keeps the typed draft', async () => {
    const { rerender, onEditSelection } = renderPreview();
    await screen.findByRole('article', { name: copy.previewAria });
    await userEvent.type(introField(), 'Hoje acordei mais leve.');
    await userEvent.type(aliasField(), 'Gui');
    await userEvent.click(screen.getByRole('button', { name: copy.editSelection }));
    expect(onEditSelection).toHaveBeenCalledWith({
      label: 'Gui',
      intro: 'Hoje acordei mais leve.',
    });
    const next: SharePayload = {
      note_ids: [11, 21, 13],
      include_commitments: false,
      label: 'Gui',
      intro: 'Hoje acordei mais leve.',
    };
    previewShare().mockResolvedValue({
      ...DOCUMENT,
      notes: [
        ...DOCUMENT.notes,
        {
          title: 'Ansiedade antes da reunião',
          body: 'Peito apertado.',
          date: '22 de dez.',
          tags: ['Ansiedade'],
        },
      ],
    });
    rerender(<SharePreview payload={next} onEditSelection={onEditSelection} />);
    await waitFor(() =>
      expect(within(article()).getByText('De Gui · 3 notas')).toBeInTheDocument(),
    );
    expect(previewShare()).toHaveBeenCalledTimes(2);
    expect(previewShare()).toHaveBeenLastCalledWith(next);
    expect(introField()).toHaveValue('Hoje acordei mais leve.');
    expect(aliasField()).toHaveValue('Gui');
    expect(screen.getByText(copy.previewLabel)).toHaveClass('section-label');
  });

  describe('the mode radiogroup (C5)', () => {
    it('is a fieldset named by its legend with three radios, Expira 24h checked and the hint as its description', async () => {
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      const fieldset = screen.getByRole('group', { name: copy.modeLegend });
      const group = within(fieldset).getByRole('radiogroup', { name: copy.modeLegend });
      expect(
        within(group)
          .getAllByRole('radio')
          .map((r) => r.textContent),
      ).toEqual([copy.modeHours24, copy.modeSingle, copy.modeText]);
      expect(radio(copy.modeHours24)).toHaveAttribute('aria-checked', 'true');
      expect(radio(copy.modeHours24)).toHaveAttribute('tabindex', '0');
      expect(radio(copy.modeSingle)).toHaveAttribute('aria-checked', 'false');
      expect(radio(copy.modeSingle)).toHaveAttribute('tabindex', '-1');
      expect(radio(copy.modeText)).toHaveAttribute('tabindex', '-1');
      expect(group).toHaveAccessibleDescription(copy.modeHintHours24);
      expect(screen.getByText(copy.modeHintHours24)).toHaveClass('sh__mode-hint');
    });

    it('arrow keys move and check the modes, the hint follows, and Só texto is reachable', async () => {
      const user = userEvent.setup();
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      radio(copy.modeHours24).focus();
      await user.keyboard('{ArrowRight}');
      expect(radio(copy.modeSingle)).toHaveFocus();
      expect(radio(copy.modeSingle)).toHaveAttribute('aria-checked', 'true');
      expect(radio(copy.modeSingle)).toHaveAttribute('tabindex', '0');
      expect(screen.getByText(copy.modeHintSingle)).toBeInTheDocument();
      expect(screen.queryByText(copy.modeHintHours24)).toBeNull();
      await user.keyboard('{End}');
      expect(radio(copy.modeText)).toHaveFocus();
      expect(radio(copy.modeText)).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByText(copy.modeHintText)).toBeInTheDocument();
      await user.keyboard('{ArrowDown}');
      expect(radio(copy.modeHours24)).toHaveAttribute('aria-checked', 'true');
      await user.click(radio(copy.modeText));
      expect(radio(copy.modeText)).toHaveAttribute('aria-checked', 'true');
    });
  });

  describe('modes → create → copy → revoke, `Só texto` (C7–C9)', () => {
    const createShare = () => vi.mocked(shareApi.createShare);
    const cta = (name: string): HTMLElement => screen.getByRole('button', { name });
    const linkBox = (): HTMLElement => screen.getByRole('region', { name: copy.linkRegion });

    /** `POST /api/shares` 201: a 24 h link created at 22:41 on the 26th (local clock). */
    const CREATED: ShareCreated = {
      id: 5,
      url: 'http://localhost:8080/s/k9x2Q7vLm3RtY8uJc4ZnB1wEx5aHq0P_6iNdD',
      mode: 'hours24',
      created_at: new Date(2026, 11, 26, 22, 41).toISOString(),
      expires_at: new Date(2026, 11, 27, 22, 41).toISOString(),
      label: '',
      note_count: 2,
    };
    /** The payload with nothing typed yet: the live alias and opening note, empty. */
    const LIVE = { note_ids: [11, 21], include_commitments: false, label: '', intro: '' };

    it('with Expira 24h the primary reads Criar link temporário over the frozen-snapshot hint; a tap creates with the live payload, busy reads Criando link… with aria-busy, and the answer opens the link box', async () => {
      let answer!: (link: ShareCreated) => void;
      createShare().mockReturnValue(
        new Promise<ShareCreated>((resolve) => {
          answer = resolve;
        }),
      );
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      expect(cta(copy.create)).toHaveClass('btn--primary');
      expect(screen.getByText(copy.createHint)).toHaveClass('sh__cta-note');
      expect(screen.queryByRole('region', { name: copy.linkRegion })).toBeNull();
      await userEvent.click(cta(copy.create));
      expect(createShare()).toHaveBeenCalledTimes(1);
      expect(createShare()).toHaveBeenCalledWith(LIVE, 'hours24');
      const busy = cta(copy.creating);
      expect(busy).toHaveAttribute('aria-busy', 'true');
      expect(busy).toBeDisabled();
      expect(screen.queryByRole('region', { name: copy.linkRegion })).toBeNull();
      await act(async () => {
        answer(CREATED);
      });
      expect(await screen.findByRole('region', { name: copy.linkRegion })).toBeInTheDocument();
      expect(screen.queryByText(copy.createHint)).toBeNull();
      expect(screen.queryByRole('button', { name: copy.create })).toBeNull();
      expect(within(linkBox()).getByText('expira em 27 de dez. 22:41')).toBeInTheDocument();
      // nothing else is created or synthesized by the flow
      expect(createShare()).toHaveBeenCalledTimes(1);
      expect(synthesizeOpening()).not.toHaveBeenCalled();
    });

    it('a failed create shows status.createError and offers Criar link temporário again', async () => {
      createShare().mockRejectedValueOnce(new Error('network error'));
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      await userEvent.click(cta(copy.create));
      expect(await screen.findByRole('alert')).toHaveTextContent(copy.status.createError);
      expect(cta(copy.create)).toBeEnabled();
      expect(screen.queryByRole('region', { name: copy.linkRegion })).toBeNull();
      createShare().mockResolvedValue(CREATED);
      await userEvent.click(cta(copy.create));
      expect(await screen.findByRole('region', { name: copy.linkRegion })).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(createShare()).toHaveBeenCalledTimes(2);
    });

    it('1 leitura creates a single_use link and the box reads expira após 1 leitura', async () => {
      createShare().mockResolvedValue({ ...CREATED, id: 6, mode: 'single_use', expires_at: null });
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      await userEvent.click(radio(copy.modeSingle));
      expect(cta(copy.create)).toBeInTheDocument();
      await userEvent.click(cta(copy.create));
      expect(createShare()).toHaveBeenCalledWith(LIVE, 'single_use');
      expect(await screen.findByText(copy.expiresAfterRead)).toBeInTheDocument();
      expect(screen.queryByText(/expira em/)).toBeNull();
    });

    it('Revogar link sits on its own row outside the link box region → the inline alertdialog with Cancelar focused → revokeShare(id) → the revoked status sentence and Criar novo link, which creates again', async () => {
      createShare().mockResolvedValue(CREATED);
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      await userEvent.click(cta(copy.create));
      const box = await screen.findByRole('region', { name: copy.linkRegion });
      const revoke = screen.getByRole('button', { name: copy.revoke });
      expect(box.contains(revoke)).toBe(false);
      expect(revoke.closest('.sh__revoke-row')).not.toBeNull();
      await userEvent.click(revoke);
      const dialog = await screen.findByRole('alertdialog', { name: copy.revokeTitle });
      expect(box.contains(dialog)).toBe(false);
      expect(within(dialog).getByRole('button', { name: strings.common.cancel })).toHaveFocus();
      await userEvent.click(within(dialog).getByRole('button', { name: copy.revokeConfirm }));
      expect(vi.mocked(shareApi.revokeShare)).toHaveBeenCalledWith(5);
      expect(await screen.findByText(copy.revoked)).toHaveAttribute('role', 'status');
      expect(screen.queryByRole('region', { name: copy.linkRegion })).toBeNull();
      expect(cta(copy.createNew)).toHaveFocus();
      await userEvent.click(cta(copy.createNew));
      expect(createShare()).toHaveBeenCalledTimes(2);
      expect(await screen.findByRole('region', { name: copy.linkRegion })).toBeInTheDocument();
      expect(screen.queryByText(copy.revoked)).toBeNull();
    });

    it('switching the mode after a link exists drops the link box: a new link is needed', async () => {
      createShare().mockResolvedValue(CREATED);
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      await userEvent.click(cta(copy.create));
      await screen.findByRole('region', { name: copy.linkRegion });
      radio(copy.modeHours24).focus();
      await userEvent.keyboard('{ArrowRight}');
      expect(screen.queryByRole('region', { name: copy.linkRegion })).toBeNull();
      expect(cta(copy.create)).toBeInTheDocument();
      expect(createShare()).toHaveBeenCalledTimes(1);
      await userEvent.click(radio(copy.modeText));
      expect(screen.queryByRole('region', { name: copy.linkRegion })).toBeNull();
      expect(cta(copy.copyText)).toBeInTheDocument();
    });

    it('Só texto: the primary reads Copiar texto do resumo, re-previews with the live alias and intro, copies that fresh document and never calls createShare', async () => {
      const FRESH: ShareDocument = {
        ...DOCUMENT,
        label: 'Gui',
        intro: 'Hoje acordei mais leve.',
        text: 'Resumo para a sessão\nDe Gui\n\nHoje acordei mais leve.\n\nCena de série disparou busca por certeza\n…',
      };
      previewShare().mockResolvedValueOnce(DOCUMENT).mockResolvedValue(FRESH);
      render(<SharePreview payload={PAYLOAD} onEditSelection={vi.fn()} />);
      await screen.findByRole('article', { name: copy.previewAria });
      expect(previewShare()).toHaveBeenCalledTimes(1);
      await userEvent.type(introField(), 'Hoje acordei mais leve.');
      await userEvent.type(aliasField(), 'Gui');
      expect(previewShare()).toHaveBeenCalledTimes(1); // typing re-previews nothing by itself
      await userEvent.click(radio(copy.modeText));
      expect(cta(copy.copyText)).toHaveClass('btn--primary');
      expect(screen.getByText(copy.textHint)).toHaveClass('sh__cta-note');
      await userEvent.click(cta(copy.copyText));
      expect(await screen.findByText(copy.textCopied)).toHaveAttribute('role', 'status');
      expect(previewShare()).toHaveBeenCalledTimes(2);
      expect(previewShare()).toHaveBeenLastCalledWith({
        note_ids: [11, 21],
        include_commitments: false,
        label: 'Gui',
        intro: 'Hoje acordei mais leve.',
      });
      expect(vi.mocked(shareText.copyToClipboard)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(shareText.copyToClipboard)).toHaveBeenCalledWith(FRESH.text);
      expect(FRESH.text).toContain('De Gui');
      expect(FRESH.text).toContain('Hoje acordei mais leve.');
      expect(DOCUMENT.text).not.toContain('De Gui'); // the stale preview would not do
      expect(createShare()).not.toHaveBeenCalled();
      expect(screen.queryByRole('region', { name: copy.linkRegion })).toBeNull();
      expect(screen.queryByText(copy.textHint)).toBeNull();
    });

    it('Só texto shows the copied status even without navigator.clipboard, through the execCommand fallback of shareText', async () => {
      vi.mocked(shareText.copyToClipboard).mockRestore();
      const execCommand = vi.fn(() => true);
      Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
      // jsdom defines a Clipboard stub: remove it, as in the in-app browsers without the API
      const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      try {
        renderPreview();
        await screen.findByRole('article', { name: copy.previewAria });
        await userEvent.click(radio(copy.modeText));
        await userEvent.click(cta(copy.copyText));
        expect(await screen.findByText(copy.textCopied)).toBeInTheDocument();
        expect(execCommand).toHaveBeenCalledTimes(1);
        expect(createShare()).not.toHaveBeenCalled();
      } finally {
        Object.defineProperty(document, 'execCommand', { value: undefined, configurable: true });
        if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      }
    });

    it('a failed Só texto copy shows status.copyError and a failed re-preview status.loadError (nothing copied, nothing created)', async () => {
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      await userEvent.click(radio(copy.modeText));
      vi.mocked(shareText.copyToClipboard).mockResolvedValue(false);
      await userEvent.click(cta(copy.copyText));
      expect(await screen.findByRole('alert')).toHaveTextContent(copy.status.copyError);
      expect(screen.queryByText(copy.textCopied)).toBeNull();
      previewShare().mockRejectedValueOnce(new Error('network error'));
      vi.mocked(shareText.copyToClipboard).mockClear();
      await userEvent.click(cta(copy.copyText));
      expect(await screen.findByRole('alert')).toHaveTextContent(copy.status.loadError);
      expect(vi.mocked(shareText.copyToClipboard)).not.toHaveBeenCalled();
      expect(createShare()).not.toHaveBeenCalled();
    });

    it('the created snapshot carries the typed opening and alias: createShare receives the intro and the label typed after the first preview', async () => {
      createShare().mockResolvedValue(CREATED);
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      await userEvent.type(introField(), 'Hoje acordei mais leve.');
      await userEvent.type(aliasField(), 'Gui');
      await userEvent.click(cta(copy.create));
      expect(createShare()).toHaveBeenCalledWith(
        {
          note_ids: [11, 21],
          include_commitments: false,
          label: 'Gui',
          intro: 'Hoje acordei mais leve.',
        },
        'hours24',
      );
    });

    it('the ✓ Texto copiado! line reverts to the hint after 2.2 s', async () => {
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      await userEvent.click(radio(copy.modeText));
      await userEvent.click(cta(copy.copyText));
      expect(await screen.findByText(copy.textCopied)).toHaveAttribute('role', 'status');
      // the real timer: the line goes away by itself and the hint returns
      await waitFor(() => expect(screen.queryByText(copy.textCopied)).toBeNull(), {
        timeout: 3000,
      });
      expect(screen.getByText(copy.textHint)).toHaveClass('sh__cta-note');
    });

    it('✓ Copiado and the ✓ Link copiado! line revert after 2.2 s, and the url can be copied again', async () => {
      createShare().mockResolvedValue(CREATED);
      renderPreview();
      await screen.findByRole('article', { name: copy.previewAria });
      await userEvent.click(cta(copy.create));
      const box = await screen.findByRole('region', { name: copy.linkRegion });
      await userEvent.click(within(box).getByRole('button', { name: copy.copy }));
      expect(await within(box).findByRole('button', { name: copy.copied })).toHaveClass(
        'is-copied',
      );
      expect(within(box).getByRole('status')).toHaveTextContent(copy.linkCopied);
      await waitFor(
        () => expect(within(box).queryByRole('button', { name: copy.copied })).toBeNull(),
        {
          timeout: 3000,
        },
      );
      expect(within(box).getByRole('button', { name: copy.copy })).toBeInTheDocument();
      expect(within(box).getByRole('status')).toHaveTextContent(copy.linkMeta);
      await userEvent.click(within(box).getByRole('button', { name: copy.copy }));
      expect(vi.mocked(shareText.copyToClipboard)).toHaveBeenCalledTimes(2);
      expect(await within(box).findByRole('button', { name: copy.copied })).toBeInTheDocument();
    });
  });
});
