import React, { useEffect, useState } from 'react';
import type { IntakeAnalysisResponse } from '../types/contract';

interface TenantPrintoutViewProps {
  data: IntakeAnalysisResponse;
  lang: 'EN' | 'ES';
  onChangeLang: (lang: 'EN' | 'ES') => void;
}

export const TenantPrintoutView: React.FC<TenantPrintoutViewProps> = ({
  data,
  lang,
  onChangeLang,
}) => {
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const printout =
    lang === 'ES' && data.tenant_printout_es ? data.tenant_printout_es : data.tenant_printout;

  useEffect(() => {
    setCheckedItems({});
  }, [data.case_id]);

  const toggleCheck = (idx: number) => {
    setCheckedItems((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleEmailPacket = () => {
    const tenantNameDisplay = data.tenant_name?.trim() || 'Anonymous Tenant';
    const premisesDisplay = data.tenant_address?.trim() || data.block_label || 'NYC Housing Court';
    const caseIdDisplay = data.case_id || 'RTC-CASE';
    const dateDisplay = data.prepared_date || new Date().toLocaleDateString('en-US');

    const subject = encodeURIComponent(
      lang === 'ES'
        ? `Su paquete para la Corte de Vivienda (${data.case_id})`
        : `Your Housing Court Packet (${data.case_id})`
    );
    const checklistLines = (printout.monday_checklist || [])
      .map((item) => `[ ] ${item}`)
      .join('\n');
    const body = encodeURIComponent(
      [
        printout.packet_heading,
        printout.packet_subheading,
        '',
        `--- ${lang === 'ES' ? 'IDENTIFICACIÓN DEL CASO' : 'CASE & TENANT IDENTIFICATION'} ---`,
        `${lang === 'ES' ? 'Inquilino' : 'Tenant Name'}: ${tenantNameDisplay}`,
        `${lang === 'ES' ? 'Dirección del inmueble' : 'Subject Premises Address'}: ${premisesDisplay}`,
        `${lang === 'ES' ? 'Expediente' : 'Case ID'}: ${caseIdDisplay}`,
        `${lang === 'ES' ? 'Fecha' : 'Date'}: ${dateDisplay}`,
        '--------------------------------------------------',
        '',
        printout.court_reminder,
        '',
        `${lang === 'ES' ? 'AYUDA DE ALQUILER' : 'YOUR RENT HELP MATCH'}: ${printout.matched_fund_title}`,
        printout.matched_fund_plain,
        `${printout.help_center_name} · ${printout.help_center_phone} (${printout.help_center_address})`,
        '',
        lang === 'ES' ? 'QUÉ TRAER A LA CORTE:' : 'WHAT TO BRING TO COURT:',
        checklistLines,
        printout.silent_block_311_script
          ? `\n311:\n${printout.silent_block_311_script}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
  };

  const checklistDetails =
    printout.checklist_details ||
    printout.monday_checklist.map((title) => ({ title, subtitle: '' }));

  const has311Script = Boolean(printout.silent_block_311_script);

  return (
    <div>
      {/* Controls Bar (hidden when printing) */}
      <div className="printout-toolbar no-print">
        <div className="lang-segmented" role="group" aria-label="Printout language">
          <button
            type="button"
            className={lang === 'EN' ? 'active' : ''}
            aria-pressed={lang === 'EN'}
            onClick={() => onChangeLang('EN')}
          >
            EN
          </button>
          <button
            type="button"
            className={lang === 'ES' ? 'active' : ''}
            aria-pressed={lang === 'ES'}
            onClick={() => onChangeLang('ES')}
          >
            ES
          </button>
        </div>

        <div className="printout-actions">
          <button type="button" className="outline-action-btn subtle" onClick={handleEmailPacket}>
            {lang === 'ES' ? 'Enviar correo' : 'Email'}
          </button>
          <button type="button" className="outline-action-btn" onClick={() => window.print()}>
            {lang === 'ES' ? 'Imprimir una página' : 'Print one page'}
          </button>
        </div>
      </div>

      {/* 1-Page Tenant Handout Sheet */}
      <article
        className={`printout-sheet ${has311Script ? 'with-311-script' : ''} ${lang === 'ES' ? 'lang-es' : ''}`}
        lang={lang === 'ES' ? 'es' : 'en'}
        aria-label="Printable 1-page tenant handout"
      >
        <header className="sheet-header">
          <div className="sheet-header-top">
            <div>
              <div className="eyebrow" style={{ marginBottom: '4px' }}>
                {lang === 'ES' ? 'PAQUETE PARA LA CORTE DE VIVIENDA' : 'HOUSING COURT PACKET'}
              </div>
              <h1 className="sheet-heading">{printout.packet_heading}</h1>
              <div className="sheet-subheading">{printout.packet_subheading}</div>
            </div>

            <div className="sheet-lawyer-box">
              <div className="eyebrow" style={{ marginBottom: '2px' }}>
                {lang === 'ES' ? 'SU ABOGADO GRATUITO' : 'YOUR FREE LAWYER'}
              </div>
              <div className="sheet-lawyer-org">{printout.legal_aid_org}</div>
              <div className="sheet-lawyer-phone">{printout.legal_aid_phone}</div>
            </div>
          </div>

          {/* Official Tenant Identification Box */}
          <div className="tenant-id-box" aria-label="Official tenant identification">
            <div className="tenant-id-cell">
              <span className="tenant-id-label">
                {lang === 'ES' ? 'INQUILINO (DEMANDADO)' : 'TENANT (RESPONDENT)'}
              </span>
              <span className="tenant-id-value tenant-id-name">
                {data.tenant_name?.trim() || 'Anonymous Tenant'}
              </span>
            </div>
            <div className="tenant-id-cell">
              <span className="tenant-id-label">
                {lang === 'ES' ? 'DIRECCIÓN DEL INMUEBLE' : 'SUBJECT PREMISES ADDRESS'}
              </span>
              <span className="tenant-id-value">
                {data.tenant_address?.trim() || data.block_label || 'NYC Housing Court'}
              </span>
            </div>
            <div className="tenant-id-cell tenant-id-meta-cell">
              <span className="tenant-id-label">
                {lang === 'ES' ? 'EXPEDIENTE Y FECHA' : 'CASE ID & DATE'}
              </span>
              <span className="tenant-id-value mono-val">
                {data.case_id || 'RTC-CASE'} · {data.prepared_date || new Date().toLocaleDateString('en-US')}
              </span>
            </div>
          </div>
        </header>

        <div className="hallway-warning-box">
          <div className="eyebrow hallway-warning-kicker">
            {lang === 'ES'
              ? 'ANTES DE FIRMAR CUALQUIER PAPEL EN EL PASILLO'
              : 'BEFORE YOU SIGN ANYTHING IN THE HALLWAY'}
          </div>
          <p className="hallway-warning-text">{printout.court_reminder}</p>
        </div>

        <div className="sheet-two-col">
          {/* Left Column: Matched Rent Relief + Conditional Silent Block 311 Script */}
          <div className="sheet-col">
            <div className="eyebrow">
              {lang === 'ES' ? 'SU AYUDA DE ALQUILER' : 'YOUR RENT HELP MATCH'}
            </div>
            <h2 className="sheet-fund-title">{printout.matched_fund_title}</h2>
            <div className="qualify-pill">
              <span className="status-dot emerald" aria-hidden="true" />
              {lang === 'ES' ? 'Usted califica' : 'You qualify'}
            </div>

            <p className="sheet-fund-desc">{printout.matched_fund_plain}</p>

            <div className="sheet-help-contact">
              <div>
                {lang === 'ES' ? 'Llame al ' : 'Call '}
                <strong className="sheet-help-phone">{printout.help_center_phone}</strong>
              </div>
              <div className="sheet-help-name">{printout.help_center_name}</div>
              <div className="sheet-help-addr">{printout.help_center_address}</div>
            </div>

            {printout.silent_block_311_script && (
              <div className="sheet-311-box">
                <div className="eyebrow sheet-311-kicker">
                  {lang === 'ES' ? 'LLAME HOY AL 311 DE NYC' : 'CALL NYC 311 TODAY'}
                </div>
                <p className="sheet-311-script">{printout.silent_block_311_script}</p>
                <div className="sheet-311-note">
                  {lang === 'ES'
                    ? 'Anote el número de queja. No retrasa su ayuda de alquiler.'
                    : 'Write down the complaint number. Does not delay your rent aid.'}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: What to Bring Monday (4 Checkboxes) */}
          <div className="sheet-col">
            <div className="eyebrow">
              {lang === 'ES' ? 'QUÉ TRAER A LA CORTE' : 'WHAT TO BRING TO COURT'}
            </div>
            <ul className="checklist-list">
              {checklistDetails.map((item, idx) => (
                <li key={idx} className="checklist-item">
                  <label className="checklist-label">
                    <input
                      type="checkbox"
                      className="checklist-box"
                      checked={Boolean(checkedItems[idx])}
                      onChange={() => toggleCheck(idx)}
                    />
                    <div>
                      <div className="checklist-title">{item.title}</div>
                      {item.subtitle && <div className="checklist-sub">{item.subtitle}</div>}
                    </div>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <footer className="sheet-footer">
          <span>
            {lang === 'ES' ? 'Preparado' : 'Prepared'} {data.prepared_date} · case {data.case_id} ·
            NYC Right-to-Counsel
          </span>
          <span>{lang === 'ES' ? 'Página 1 de 1' : 'Page 1 of 1'}</span>
        </footer>
      </article>
    </div>
  );
};
