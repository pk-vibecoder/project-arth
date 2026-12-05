import React, { useRef, useState } from 'react';
import { Upload, X, CheckCircle2 } from 'lucide-react';
import { parseStatementCsv, type ColumnMapping } from '../engine/statementParser';
import type { Category, Transaction } from '../engine/types';
import { parsePdfStatement } from '../utils/pdfParser';

interface Props {
  learnedRules: Record<string, Category>;
  onImport: (txs: Transaction[]) => Promise<number>;
  onClose: () => void;
}

export const StatementImportModal: React.FC<Props> = ({ learnedRules, onImport, onClose }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null);
  const [pdfPassword, setPdfPassword] = useState('');
  const [csvRaw, setCsvRaw] = useState('');
  const [headers, setHeaders] = useState<string[] | null>(null);
  const [dateIdx, setDateIdx] = useState(0);
  const [descIdx, setDescIdx] = useState(1);
  const [debitIdx, setDebitIdx] = useState(2);
  const [creditIdx, setCreditIdx] = useState(-1);

  async function importPdf(file: File, password?: string) {
    try {
      const txs = await parsePdfStatement(file, learnedRules, password);
      if (txs.length === 0) {
        setError('No readable transaction lines found in this PDF. Try exporting CSV from your bank portal.');
        setStatus('');
        setPendingPdfFile(null);
        return;
      }
      const added = await onImport(txs);
      setPendingPdfFile(null);
      setPdfPassword('');
      setStatus(`Imported ${added} new transactions from PDF (${txs.length} parsed).`);
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name;
      if (name === 'PasswordException') {
        setPendingPdfFile(file);
        setStatus('');
        setError(
          password
            ? 'Incorrect PDF password. Please try again.'
            : 'This PDF is password-protected. Enter the PDF password below (never saved or sent anywhere).',
        );
      } else {
        setPendingPdfFile(null);
        setError(err instanceof Error ? err.message : 'Failed to parse PDF statement.');
        setStatus('');
      }
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setStatus(`Reading ${file.name}...`);
    setHeaders(null);
    setPendingPdfFile(null);

    try {
      if (file.name.toLowerCase().endsWith('.pdf')) {
        await importPdf(file);
      } else {
        const text = await file.text();
        const res = parseStatementCsv(text, learnedRules);
        if (res.needsColumnMapping) {
          setCsvRaw(text);
          setHeaders(res.headers);
          setStatus('Non-standard CSV headers detected. Map your columns below:');
          return;
        }
        if (res.transactions.length === 0) {
          setError('No valid transactions found in this CSV.');
          setStatus('');
          return;
        }
        const added = await onImport(res.transactions);
        setStatus(`Detected ${res.detectedFormat.toUpperCase()} format — imported ${added} new transactions.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse statement');
      setStatus('');
    } finally {
      e.target.value = '';
    }
  }

  async function applyCustomMapping() {
    if (!csvRaw) return;
    const mapping: ColumnMapping = {
      dateIndex: dateIdx,
      descriptionIndex: descIdx,
      debitIndex: debitIdx,
      creditIndex: creditIdx,
    };
    const res = parseStatementCsv(csvRaw, learnedRules, mapping);
    const added = await onImport(res.transactions);
    setHeaders(null);
    setStatus(`Imported ${added} transactions using custom column mapping.`);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md bg-[#131620] border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-[#6E56CF] font-semibold">Import Statement</p>
            <h2 className="text-lg font-semibold text-white mt-0.5">HDFC, ICICI, SBI, Axis & PDF</h2>
          </div>
          <button onClick={onClose} className="p-2 rounded-full bg-white/5 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <input ref={fileRef} type="file" accept=".csv,.pdf,text/csv,application/pdf" onChange={handleFile} className="sr-only" />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="w-full py-8 px-4 rounded-2xl border border-dashed border-white/20 bg-[#0B0D12] hover:border-[#6E56CF] transition flex flex-col items-center gap-2 text-center"
        >
          <Upload className="w-6 h-6 text-[#6E56CF]" />
          <span className="text-sm font-medium text-white">Tap to upload CSV or PDF statement</span>
          <span className="text-xs text-slate-400">Parsed locally on your device — never leaves your phone</span>
        </button>

        {status && (
          <div className="p-3.5 rounded-2xl bg-[#22C55E]/10 border border-[#22C55E]/25 text-xs text-[#22C55E] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{status}</span>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-2xl bg-[#EF4444]/10 border border-[#EF4444]/25 text-xs text-[#EF4444]">
            {error}
          </div>
        )}

        {pendingPdfFile && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError('');
              setStatus(`Unlocking ${pendingPdfFile.name}...`);
              await importPdf(pendingPdfFile, pdfPassword);
            }}
            className="space-y-3 p-4 rounded-2xl bg-[#0B0D12] border border-white/10 text-xs"
          >
            <p className="text-slate-300 font-medium">
              Unlock {pendingPdfFile.name}
            </p>
            <input
              type="password"
              required
              autoFocus
              value={pdfPassword}
              onChange={(e) => setPdfPassword(e.target.value)}
              placeholder="PDF password (e.g. DOB or Customer ID)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#131620] border border-white/10 text-white focus:outline-none focus:border-[#6E56CF]"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#6E56CF] text-white font-semibold"
            >
              Unlock &amp; Import PDF
            </button>
          </form>
        )}

        {headers && (
          <div className="space-y-3 p-4 rounded-2xl bg-[#0B0D12] border border-white/10 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-slate-400">
                Date Column
                <select value={dateIdx} onChange={(e) => setDateIdx(Number(e.target.value))} className="mt-1 w-full p-2 rounded-lg bg-[#131620] text-white border border-white/10">
                  {headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </label>
              <label className="text-slate-400">
                Description
                <select value={descIdx} onChange={(e) => setDescIdx(Number(e.target.value))} className="mt-1 w-full p-2 rounded-lg bg-[#131620] text-white border border-white/10">
                  {headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </label>
              <label className="text-slate-400">
                Debit / Withdrawal
                <select value={debitIdx} onChange={(e) => setDebitIdx(Number(e.target.value))} className="mt-1 w-full p-2 rounded-lg bg-[#131620] text-white border border-white/10">
                  {headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </label>
              <label className="text-slate-400">
                Credit (Optional)
                <select value={creditIdx} onChange={(e) => setCreditIdx(Number(e.target.value))} className="mt-1 w-full p-2 rounded-lg bg-[#131620] text-white border border-white/10">
                  <option value={-1}>None</option>
                  {headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </label>
            </div>
            <button onClick={applyCustomMapping} className="w-full py-2.5 rounded-xl bg-[#6E56CF] text-white font-medium">
              Import Mapped Columns
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
