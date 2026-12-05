import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpDown,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Card, EmptyState, PageHeader, TransactionItem, TransactionStatus } from '../components/UI';
import { date, money } from '../utils/format';
import { accountIdOf, runningBalances } from '../utils/ledger';
import ResourceGate from '../components/ResourceGate';
import useTransactionDetails from '../hooks/useTransactionDetails';

const RANGES = [
  ['all', 'All time', null],
  ['7', 'Last 7 days', 7],
  ['30', 'Last 30 days', 30],
];
const typeLabel = (type) => (type === 'credit' ? 'Credit' : 'Debit');
/** Rows per page. */
export const PAGE_SIZE = 8;

/** ISO date (YYYY-MM-DD) for `days` ago in local time, matching how transaction dates are stored. */
function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function Transactions() {
  const { transactions, accounts, resources, preferences } = useApp();
  // The search term lives in the URL so the top-bar search and this field stay in sync.
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { hrefFor, dialog } = useTransactionDetails();
  const search = searchParams.get('search') || '';
  const [category, setCategory] = useState('All');
  const [type, setType] = useState('All');
  const [range, setRange] = useState('all');
  const [sort, setSort] = useState('newest');
  const categories = ['All', ...new Set(transactions.map((t) => t.category))];

  function setSearch(value) {
    setSearchParams(value ? { search: value } : {}, { replace: true });
  }
  const filtersActive = Boolean(search) || category !== 'All' || type !== 'All' || range !== 'all';
  function clearFilters() {
    setSearch('');
    setCategory('All');
    setType('All');
    setRange('all');
  }

  const filtered = useMemo(() => {
    const days = RANGES.find(([key]) => key === range)?.[2];
    const since = days ? isoDaysAgo(days) : null;
    return transactions
      .filter(
        (t) =>
          (!search || `${t.description} ${t.id}`.toLowerCase().includes(search.toLowerCase())) &&
          (category === 'All' || t.category === category) &&
          (type === 'All' || t.type === type) &&
          (!since || t.date >= since),
      )
      .sort((a, b) =>
        sort === 'newest' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date),
      );
  }, [transactions, search, category, type, range, sort]);
  // Running balances come from the full list (newest first, as the API sends it), so a row's
  // balance is the same whatever filters or sort order are applied.
  const balances = useMemo(() => runningBalances(transactions, accounts), [transactions, accounts]);
  const accountName = (t) => accounts.find((a) => a.id === accountIdOf(t, accounts))?.name ?? '—';

  // The page resets to 1 whenever a filter or the sort changes: the page number is stored with
  // the filter state it belongs to and ignored once that state changes.
  const filterKey = [search, category, type, range, sort].join('|');
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = pageState.key === filterKey ? Math.min(pageState.page, pageCount) : 1;
  const goToPage = (next) => setPageState({ key: filterKey, page: next });
  const first = (page - 1) * PAGE_SIZE;
  const visible = filtered.slice(first, first + PAGE_SIZE);

  return (
    <>
      <PageHeader title="Activity" description="Search, filter and review your transactions." />
      <ResourceGate need={[resources.transactions]} label="transactions">
        <Card className={preferences.compact ? 'transactions-compact' : ''}>
          {/* Each control has a visible caption. Its spoken name ("Filter by category") already
              contains the caption's word, so the caption is hidden from screen readers. */}
          <div className="filters grid xs-cols-2 md-cols-3 lg-split">
            <div className="filter-field filter-search">
              <span className="filter-caption" aria-hidden="true">
                Search
              </span>
              <label className="search-field">
                <Search size={17} aria-hidden="true" />
                <input
                  aria-label="Search transactions"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search transactions…"
                />
              </label>
            </div>
            <div className="filter-field">
              <span className="filter-caption" aria-hidden="true">
                Category
              </span>
              <label>
                <Filter size={16} aria-hidden="true" />
                <select
                  aria-label="Filter by category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c === 'All' ? 'All categories' : c}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="filter-field">
              <span className="filter-caption" aria-hidden="true">
                Type
              </span>
              <label>
                <SlidersHorizontal size={16} aria-hidden="true" />
                <select
                  aria-label="Filter by type"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                >
                  <option value="All">All types</option>
                  <option value="credit">Credits</option>
                  <option value="debit">Debits</option>
                </select>
              </label>
            </div>
            <div className="filter-field">
              <span className="filter-caption" aria-hidden="true">
                Date
              </span>
              <label>
                <CalendarDays size={16} aria-hidden="true" />
                <select
                  aria-label="Filter by date"
                  value={range}
                  onChange={(e) => setRange(e.target.value)}
                >
                  {RANGES.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="filter-field">
              <span className="filter-caption" aria-hidden="true">
                Sort by
              </span>
              <label>
                <ArrowUpDown size={16} aria-hidden="true" />
                <select
                  aria-label="Sort order"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                </select>
              </label>
            </div>
          </div>
          <div className="results-bar row-between">
            <p className="results-count" aria-live="polite">
              {filtered.length > PAGE_SIZE
                ? `Showing ${first + 1}–${first + visible.length} of ${filtered.length} transactions`
                : `${filtered.length} transaction${filtered.length === 1 ? '' : 's'}`}
            </p>
            {filtersActive && (
              <button type="button" className="btn btn-ghost" onClick={clearFilters}>
                <X size={15} aria-hidden="true" /> Clear filters
              </button>
            )}
          </div>
          {/* A statement-style table: the date sits in each row, each row names its account, and
              Balance is the account's running balance after that transaction (pending items have
              not changed it yet). Type is shown in words beside the category, and the amount's
              sign and colour repeat it. */}
          {visible.length > 0 && (
            <div className="desktop-table">
              <table className="activity-table">
                <colgroup>
                  <col className="col-date" />
                  <col />
                  <col className="col-account" />
                  <col className="col-amount" />
                  <col className="col-balance" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Description</th>
                    <th scope="col">Account</th>
                    <th scope="col" className="num">
                      Amount
                    </th>
                    <th scope="col" className="num">
                      Balance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((t) => {
                    const balance = balances.get(t.id);
                    return (
                      // The whole row opens the details; the description is the link, so it also
                      // works from the keyboard and for screen readers.
                      <tr
                        key={t.id}
                        className="activity-row"
                        onClick={(event) => {
                          if (!event.target.closest('a')) navigate(hrefFor(t.id));
                        }}
                      >
                        <td className="date-cell">{date(t.date)}</td>
                        <td>
                          <strong>
                            <Link className="activity-open" to={hrefFor(t.id)}>
                              {t.description}
                            </Link>{' '}
                            <TransactionStatus status={t.status} />
                          </strong>
                          <small>
                            {t.category} · <span>{typeLabel(t.type)}</span>
                          </small>
                        </td>
                        <td className="account-cell">{accountName(t)}</td>
                        <td className={`${t.type === 'credit' ? 'positive' : 'negative'} num`}>
                          {t.type === 'credit' ? '+' : ''}
                          {money(t.amount)}
                        </td>
                        <td className="num balance-cell">
                          {balance === null || balance === undefined ? (
                            <span title="Pending: not yet in the balance">—</span>
                          ) : (
                            money(balance)
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="mobile-transactions">
            {visible.map((t) => (
              <TransactionItem
                key={t.id}
                transaction={t}
                to={hrefFor(t.id)}
                account={accountName(t)}
                balance={balances.get(t.id) ?? null}
              />
            ))}
          </div>
          {pageCount > 1 && (
            <nav className="pagination row-between" aria-label="Transaction pages">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => goToPage(page - 1)}
                disabled={page === 1}
              >
                <ChevronLeft size={16} aria-hidden="true" /> Previous
              </button>
              <span className="pagination-status">
                Page {page} of {pageCount}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => goToPage(page + 1)}
                disabled={page === pageCount}
              >
                Next <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          )}
          {filtered.length === 0 && (
            <EmptyState
              icon={SearchX}
              title="No matching transactions"
              message="Try a different search or filter."
            />
          )}
        </Card>
      </ResourceGate>
      {dialog}
    </>
  );
}
