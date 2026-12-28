import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import { type AgendaRead, type SessionNote } from '@/features/sessions/api';
import { ShareSelection } from './ShareSelection';

const copy = strings.share;

function tag(id: number, name: string) {
  return { id, name, kind: 'custom' as const };
}

function note(overrides: Partial<SessionNote> = {}): SessionNote {
  return {
    id: 12,
    client_id: '11111111-1111-4111-8111-111111111111',
    title: 'Culpa no domingo',
    body: 'Depois de uma semana focado, senti culpa por querer um tempo só meu.',
    occurred_at: '2026-12-23T22:40:00Z',
    status: 'para_levar',
    source: 'text',
    raw_transcript: null,
    tags: [],
    has_audio: false,
    created_at: '2026-12-23T22:40:00Z',
    appointment_id: null,
    ...overrides,
  };
}

const agenda: AgendaRead = {
  number: 7,
  next_appointment_on: null,
  commitments: [
    { id: 3, text: 'Pausar antes de responder no trabalho', done: false },
    { id: 4, text: 'Uma caminhada por lazer, sem meta', done: false },
    { id: 5, text: 'Dizer não a uma tarefa extra', done: true },
  ],
  items: [
    note({ id: 12, tags: [tag(1, 'culpa')] }),
    note({
      id: 13,
      title: 'Ansiedade antes da reunião',
      occurred_at: '2026-12-22T10:00:00Z',
      source: 'voice',
      tags: [tag(2, 'ansiedade'), tag(3, 'trabalho')],
    }),
    note({ id: 14, title: 'Cansaço na sexta', occurred_at: '2026-12-20T10:00:00Z' }),
    note({
      id: 11,
      title: 'Cena de série disparou busca por certeza',
      status: 'rola',
      appointment_id: 6,
      occurred_at: '2026-12-18T10:00:00Z',
    }),
  ],
  rolled_from: 6,
};

/** A Caderno note that is not on the agenda (what `searchNotes` answers). */
const HIT: SessionNote = note({
  id: 21,
  title: 'Sono ruim depois de ver notícias',
  occurred_at: '2026-12-09T10:00:00Z',
  status: 'citado',
  tags: [tag(4, 'sono'), tag(5, 'saúde')],
});

interface HarnessProps {
  agendaProp?: AgendaRead;
  /** `null` while no search was answered; `[]` once one came back empty. */
  hits?: SessionNote[] | null;
  searchFailed?: boolean;
}

/**
 * The selection under a stateful owner, the way `ShareSheet` drives it: `onToggle` and
 * `onSearch` are recorded and applied, so a test reads the result off the DOM.
 */
function renderSelection({
  agendaProp = agenda,
  hits = null,
  searchFailed = false,
}: HarnessProps = {}) {
  const onToggle = vi.fn();
  const onSearch = vi.fn();
  let latest: HarnessProps = { agendaProp, hits, searchFailed };
  function Harness(props: HarnessProps) {
    const {
      agendaProp: currentAgenda = agenda,
      hits: currentHits = null,
      searchFailed: failed = false,
    } = props;
    const [selected, setSelected] = useState<number[]>([]);
    const [include, setInclude] = useState(false);
    const [search, setSearch] = useState('');
    return (
      <ShareSelection
        agenda={currentAgenda}
        selected={selected}
        onToggle={(id, checked) => {
          onToggle(id, checked);
          setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
        }}
        search={search}
        onSearch={(q) => {
          onSearch(q);
          setSearch(q);
        }}
        hits={currentHits}
        searchFailed={failed}
        includeCommitments={include}
        onIncludeCommitments={setInclude}
      />
    );
  }
  const utils = render(<Harness {...latest} />);
  const rerenderWith = (next: HarnessProps) => {
    latest = { ...latest, ...next };
    return utils.rerender(<Harness {...latest} />);
  };
  return { ...utils, rerenderWith, onToggle, onSearch };
}

const agendaRegion = (): HTMLElement => screen.getByRole('region', { name: copy.agendaTitle });
const otherRegion = (): HTMLElement => screen.getByRole('region', { name: copy.otherTitle });
const counter = (): HTMLElement => screen.getByRole('status');

describe('ShareSelection (step 1)', () => {
  it('shows the current agenda on top as label-wrapped native checkboxes with nothing checked and the 0 counter in role=status', () => {
    renderSelection();
    const region = agendaRegion();
    const boxes = within(region).getAllByRole('checkbox');
    expect(boxes).toHaveLength(4);
    for (const box of boxes) {
      expect(box).not.toBeChecked();
      expect(box.closest('label')).toHaveClass('sh__row');
    }
    // the row text names the checkbox: title + short date · tags
    expect(
      within(region).getByRole('checkbox', { name: /Ansiedade antes da reunião/ }),
    ).not.toBeChecked();
    expect(within(region).getByText('22 de dez. · Ansiedade, Trabalho')).toBeInTheDocument();
    expect(within(region).getByText('20 de dez.')).toBeInTheDocument();
    expect(counter()).toHaveTextContent('0 selecionadas · o restante fica só com você');
    expect(screen.queryByRole('button', { name: copy.toPreview })).toBeNull(); // the sheet's footer, not the list's
  });

  it('caps the agenda block at the 40 items SharePayload accepts', () => {
    const items = Array.from({ length: 45 }, (_, i) =>
      note({ id: 100 + i, title: `Nota ${i + 1}` }),
    );
    renderSelection({ agendaProp: { ...agenda, commitments: [], items } });
    expect(within(agendaRegion()).getAllByRole('checkbox')).toHaveLength(40);
    expect(screen.queryByRole('checkbox', { name: /Nota 41/ })).toBeNull();
    expect(counter()).toHaveTextContent('0 selecionadas');
  });

  it('checking a row reports onToggle and the counter reads 1 selecionada; unchecking goes back to 0', async () => {
    const { onToggle } = renderSelection();
    await userEvent.click(
      within(agendaRegion()).getByRole('checkbox', { name: /Culpa no domingo/ }),
    );
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith(12, true);
    expect(counter()).toHaveTextContent('1 selecionada · o restante fica só com você');
    expect(counter()).toHaveClass('sh__count');
    await userEvent.click(
      within(agendaRegion()).getByRole('checkbox', { name: /Culpa no domingo/ }),
    );
    expect(onToggle).toHaveBeenLastCalledWith(12, false);
    expect(counter()).toHaveTextContent('0 selecionadas · o restante fica só com você');
  });

  it('has a search field labelled Buscar no caderno that reports what is typed; a hit renders as a checkbox row with its date and tags', async () => {
    const { rerenderWith, onSearch } = renderSelection();
    const input = screen.getByRole('searchbox', { name: copy.searchLabel });
    expect(input).toHaveAttribute('placeholder', copy.searchPlaceholder);
    expect(within(otherRegion()).queryByRole('checkbox')).toBeNull();
    await userEvent.type(input, 'notícias');
    expect(onSearch).toHaveBeenLastCalledWith('notícias');
    expect(input).toHaveValue('notícias');
    rerenderWith({ hits: [HIT] });
    const hit = within(otherRegion()).getByRole('checkbox', {
      name: /Sono ruim depois de ver notícias/,
    });
    expect(hit).not.toBeChecked();
    expect(hit.closest('label')).toHaveClass('sh__row');
    expect(within(otherRegion()).getByText('9 de dez. · Sono, Saúde')).toBeInTheDocument();
    expect(within(otherRegion()).queryByText(copy.alreadyAgenda)).toBeNull();
  });

  it('says Nenhuma nota encontrada only once an answered search came back empty, and the load error when it failed', async () => {
    const { rerenderWith } = renderSelection();
    expect(screen.queryByText(copy.searchNone)).toBeNull(); // no search yet
    await userEvent.type(screen.getByRole('searchbox', { name: copy.searchLabel }), 'zzz');
    expect(screen.queryByText(copy.searchNone)).toBeNull(); // typed, not yet answered
    rerenderWith({ hits: [] });
    expect(within(otherRegion()).getByText(copy.searchNone)).toHaveAttribute('role', 'status');
    rerenderWith({ hits: null, searchFailed: true });
    expect(within(otherRegion()).getByRole('alert')).toHaveTextContent(copy.status.loadError);
    expect(screen.queryByText(copy.searchNone)).toBeNull();
  });

  it('a hit that is already in the agenda shows já na pauta and toggles the agenda row instead of adding a second selection', async () => {
    const { rerenderWith, onToggle } = renderSelection();
    rerenderWith({ hits: [agenda.items[1] as SessionNote] });
    const inSearch = within(otherRegion()).getByRole('checkbox', {
      name: /Ansiedade antes da reunião/,
    });
    expect(within(otherRegion()).getByText(copy.alreadyAgenda)).toBeInTheDocument();
    await userEvent.click(inSearch);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith(13, true);
    // one selection, mirrored on both rows
    expect(
      within(agendaRegion()).getByRole('checkbox', { name: /Ansiedade antes da reunião/ }),
    ).toBeChecked();
    expect(inSearch).toBeChecked();
    expect(counter()).toHaveTextContent('1 selecionada · o restante fica só com você');
  });

  it('offers the commitments as one optional row, unchecked by default; checking it lists them without counting as a note', async () => {
    renderSelection();
    const group = screen.getByRole('region', { name: copy.commitmentsTitle });
    const box = within(group).getByRole('checkbox', {
      name: /Incluir os combinados da última sessão \(3\)/,
    });
    expect(box).not.toBeChecked();
    expect(within(group).getByText(copy.includeCommitmentsHint)).toHaveClass('sh__row-hint');
    expect(within(group).queryByRole('list')).toBeNull();
    await userEvent.click(box);
    expect(box).toBeChecked();
    const list = within(group).getByRole('list', { name: copy.commitmentsTitle });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Pausar antes de responder no trabalho',
      'Uma caminhada por lazer, sem meta',
      'Dizer não a uma tarefa extra',
    ]);
    expect(counter()).toHaveTextContent('0 selecionadas');
    expect(screen.queryByRole('button')).toBeNull(); // the selection has no button of its own
  });

  it('reads Incluir o combinado (1) for a single commitment and hides the block when the last session left none', () => {
    const first = renderSelection({
      agendaProp: {
        ...agenda,
        commitments: [agenda.commitments[0] as AgendaRead['commitments'][number]],
      },
    });
    expect(
      within(screen.getByRole('region', { name: copy.commitmentsTitle })).getByRole('checkbox', {
        name: /^Incluir o combinado da última sessão \(1\)/,
      }),
    ).toBeInTheDocument();
    first.unmount();
    renderSelection({ agendaProp: { ...agenda, commitments: [] } });
    expect(screen.queryByRole('region', { name: copy.commitmentsTitle })).toBeNull();
    expect(screen.queryByText(copy.includeCommitmentsHint)).toBeNull();
  });
});
