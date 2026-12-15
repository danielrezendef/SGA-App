import React from "react";
import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import { resolveDocumentLogo } from "@/lib/documentLogo";
import { PDF_A4, PDF_COLORS as C, pdfBackgroundStyle, pdfStatusColors } from "@/lib/pdfTheme";
import {
  chaveDoDia,
  distribuirBlocos,
  montarBlocos,
  totaisPorAno,
  totaisPorStatus,
  type BlocoAno,
  type BlocoMes,
  type BlocoRelatorio,
} from "@shared/agendaRelatorio";

export type AgendaAppointment = {
  id: number;
  descricao: string;
  dataEvento: string | Date;
  horario: string;
  enderecoCerimonia: string;
  status: string;
};

type Bloco = BlocoRelatorio<AgendaAppointment>;

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const DIAS_SEMANA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

const MARGEM = 28;
const TOPO = 16;
const RODAPE = 26;
// Pequena folga para diferenças de métrica da fonte: um bloco nunca vaza da folha.
const FOLGA = 6;
const ALTURA_UTIL = PDF_A4.height - TOPO - RODAPE - FOLGA;

const styles = StyleSheet.create({
  page: {
    height: PDF_A4.height,
    paddingTop: TOPO,
    paddingHorizontal: MARGEM,
    paddingBottom: RODAPE,
    fontFamily: "Helvetica",
    fontSize: 8,
    color: C.text,
    backgroundColor: C.background,
  },
  header: { height: 32, marginBottom: 6, justifyContent: "center" },
  logo: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 72,
    height: 32,
    objectFit: "contain",
    objectPosition: "left",
  },
  title: {
    textAlign: "center",
    fontSize: 17,
    fontWeight: "bold",
    letterSpacing: 3,
    color: C.accentDeep,
  },

  // Resumo: total geral, de cada status (na cor dele) e de cada ano, numa faixa só.
  summary: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 0.7,
    borderColor: C.sand,
    backgroundColor: C.card,
  },
  summaryTotal: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 14,
  },
  summaryDivider: { alignSelf: "stretch", width: 0.6, marginRight: 14, backgroundColor: C.sand },
  summaryStatusNumber: { fontSize: 14, fontWeight: "bold", lineHeight: 1 },
  summaryStatusLabel: { marginLeft: 5, fontSize: 7.5, fontWeight: "bold", lineHeight: 1.25 },
  summaryTotalNumber: { fontSize: 18, fontWeight: "bold", lineHeight: 1, color: C.accentDeep },
  summaryTotalLabel: { marginLeft: 7, fontSize: 7, lineHeight: 1.25, color: C.secondary },
  summaryYears: { flex: 1, flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 3 },
  summaryYear: { flexDirection: "row", alignItems: "baseline" },
  summaryYearLabel: { fontSize: 8, color: C.secondary },
  summaryYearNumber: { marginLeft: 5, fontSize: 11, fontWeight: "bold", color: C.accentDeep },
  filter: { marginTop: 4, fontSize: 7, color: C.secondary },

  // Ano: número, linha fina e quantidade.
  year: { flexDirection: "row", alignItems: "center", paddingTop: 7, paddingBottom: 4 },
  yearNumber: { fontSize: 13, fontWeight: "bold", letterSpacing: 1, lineHeight: 1, color: C.accentDeep },
  yearContinued: { marginLeft: 5, fontSize: 7, color: C.secondary },
  yearLine: { flex: 1, height: 0.7, marginHorizontal: 8, backgroundColor: C.sand },
  yearTotal: { fontSize: 7.5, color: C.secondary },

  // Mês: um cartão, com o nome à esquerda e uma linha por evento.
  month: {
    flexDirection: "row",
    marginBottom: 3,
    paddingHorizontal: 10,
    borderRadius: 7,
    borderWidth: 0.7,
    borderColor: C.border,
    backgroundColor: C.card,
  },
  monthSide: {
    width: 54,
    marginRight: 9,
    borderRightWidth: 0.6,
    borderRightColor: C.border,
    justifyContent: "center",
  },
  monthName: { fontSize: 8, lineHeight: 1.2, fontWeight: "bold", color: C.accentDeep },
  monthContinued: { fontSize: 6.5, lineHeight: 1.2, color: C.secondary },
  monthEvents: { flex: 1, minWidth: 0 },
  event: { flexDirection: "row", alignItems: "flex-start", paddingTop: 3.6, paddingBottom: 2.8 },
  eventDivider: { borderTopWidth: 0.5, borderTopColor: C.border },
  day: { width: 14, fontSize: 8.5, lineHeight: 1.2, fontWeight: "bold", color: C.accentDeep },
  weekday: { width: 22, paddingTop: 1.4, fontSize: 6.5, lineHeight: 1.2, color: C.secondary },
  time: { width: 34, fontSize: 8.5, lineHeight: 1.2, fontWeight: "bold", color: C.accentDeep },
  name: { flex: 1, minWidth: 0, paddingRight: 10, fontSize: 8.5, lineHeight: 1.2, fontWeight: "bold" },
  place: { flex: 1.5, minWidth: 0, paddingTop: 1, fontSize: 7.2, lineHeight: 1.25, color: C.secondary },

  empty: { paddingTop: 30, textAlign: "center", fontSize: 9, color: C.secondary },
  footer: {
    position: "absolute",
    left: MARGEM,
    right: MARGEM,
    bottom: 8,
    paddingTop: 4,
    borderTopWidth: 0.6,
    borderTopColor: C.border,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: C.secondary,
  },
});

const contarEventos = (total: number) => `${total} ${total === 1 ? "evento" : "eventos"}`;

/** Não parte palavras com hífen ("Valin-hos"); só corta as que nem cabem na coluna. */
function semHifen(palavra: string) {
  return palavra.length > 24 ? (palavra.match(/.{1,12}/g) ?? [palavra]) : [palavra];
}

const ROTULO_STATUS: Record<string, [singular: string, plural: string]> = {
  confirmado: ["confirmado", "confirmados"],
  orcamento: ["orçamento", "orçamentos"],
  concluido: ["concluído", "concluídos"],
};

function rotuloStatus(status: string, total: number) {
  return ROTULO_STATUS[status]?.[total === 1 ? 0 : 1] ?? status;
}

function diaDaSemana(chave: string) {
  return DIAS_SEMANA[new Date(`${chave}T12:00:00`).getDay()];
}

function Cabecalho({ appointments, logo, filtro }: {
  appointments: AgendaAppointment[];
  logo?: string | null;
  filtro?: string;
}) {
  const total = appointments.length;
  const porStatus = totaisPorStatus(appointments);
  // Com um status só, o próprio total já o representa: nome e cor vão nele.
  const unico = porStatus.length === 1 ? porStatus[0].status : undefined;
  const corUnica = unico ? { color: pdfStatusColors(unico).color } : {};
  const evento = total === 1 ? "evento" : "eventos";
  return (
    <View>
      <View style={styles.header}>
        <Image style={styles.logo} src={resolveDocumentLogo(logo)} />
        <Text style={styles.title}>AGENDA</Text>
      </View>
      <View style={styles.summary}>
        <View style={styles.summaryTotal}>
          <Text style={[styles.summaryTotalNumber, corUnica]}>{total}</Text>
          <Text style={[styles.summaryTotalLabel, corUnica]}>
            {!unico ? evento : unico === "orcamento" ? rotuloStatus(unico, total) : `${evento}\n${rotuloStatus(unico, total)}`}
          </Text>
        </View>
        {total > 0 && <View style={styles.summaryDivider} />}
        {!unico && porStatus.map(item => {
          const cor = { color: pdfStatusColors(item.status).color };
          return (
            <View key={item.status} style={styles.summaryTotal}>
              <Text style={[styles.summaryStatusNumber, cor]}>{item.total}</Text>
              <Text style={[styles.summaryStatusLabel, cor]}>{rotuloStatus(item.status, item.total)}</Text>
            </View>
          );
        })}
        {porStatus.length > 1 && <View style={styles.summaryDivider} />}
        <View style={styles.summaryYears}>
          {totaisPorAno(appointments).map(item => (
            <View key={item.ano} style={styles.summaryYear}>
              <Text style={styles.summaryYearLabel}>{item.ano}</Text>
              <Text style={styles.summaryYearNumber}>{item.total}</Text>
            </View>
          ))}
        </View>
      </View>
      {filtro && <Text style={styles.filter}>{filtro}</Text>}
    </View>
  );
}

function Ano({ bloco }: { bloco: BlocoAno }) {
  return (
    <View style={styles.year}>
      <Text style={styles.yearNumber}>{bloco.ano}</Text>
      {bloco.continuacao && <Text style={styles.yearContinued}>continuação</Text>}
      <View style={styles.yearLine} />
      <Text style={styles.yearTotal}>{contarEventos(bloco.total)}</Text>
    </View>
  );
}

function Mes({ bloco }: { bloco: BlocoMes<AgendaAppointment> }) {
  return (
    <View style={styles.month}>
      <View style={styles.monthSide}>
        <Text style={styles.monthName}>{MESES[bloco.mes - 1]}</Text>
        {bloco.continuacao && <Text style={styles.monthContinued}>continuação</Text>}
      </View>
      <View style={styles.monthEvents}>
        {bloco.eventos.map((evento, index) => {
          const chave = chaveDoDia(evento.dataEvento);
          // No mesmo dia, a data aparece só na primeira linha.
          const mesmoDia = index > 0 && chaveDoDia(bloco.eventos[index - 1].dataEvento) === chave;
          return (
            <View
              key={evento.id}
              style={index > 0 && !mesmoDia ? [styles.event, styles.eventDivider] : styles.event}
            >
              <Text style={styles.day}>{mesmoDia ? "" : chave.slice(8, 10)}</Text>
              <Text style={styles.weekday}>{mesmoDia ? "" : diaDaSemana(chave)}</Text>
              <Text style={styles.time}>{evento.horario?.slice(0, 5)}</Text>
              <Text
                style={[styles.name, { color: pdfStatusColors(evento.status).color }]}
                hyphenationCallback={semHifen}
              >
                {evento.descricao}
              </Text>
              <Text style={styles.place} hyphenationCallback={semHifen}>{evento.enderecoCerimonia}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function BlocoView({ bloco }: { bloco: Bloco }) {
  return bloco.tipo === "ano" ? <Ano bloco={bloco} /> : <Mes bloco={bloco} />;
}

type LayoutNode = {
  type?: string;
  box?: { height: number; marginTop?: number; marginBottom?: number };
  children?: LayoutNode[];
};

function findContainer(node: LayoutNode, count: number): LayoutNode | undefined {
  if (node.type === "VIEW" && node.children?.length === count) return node;
  return node.children?.map(child => findContainer(child, count)).find(Boolean);
}

type PDFAgendaProps = {
  /** Agendamentos já filtrados como na tela. */
  appointments: AgendaAppointment[];
  logo?: string | null;
  background?: string | null;
  /** Busca/período aplicados na tela, para o total não parecer o da agenda toda. */
  filtro?: string;
  generatedAt?: Date;
};

/** Mede o cabeçalho e cada bloco numa folha de rascunho e monta as folhas finais. */
export async function preparePDFAgenda(props: PDFAgendaProps) {
  const blocos = montarBlocos(props.appointments);
  if (!blocos.length) return <PDFAgenda {...props} folhas={[[]]} />;

  let alturas: number[] | undefined;
  const { pdf } = await import("@react-pdf/renderer");
  await pdf(
    <Document
      onRender={result => {
        const layout = (result as { _INTERNAL__LAYOUT__DATA_?: LayoutNode })
          ._INTERNAL__LAYOUT__DATA_;
        const container = layout && findContainer(layout, blocos.length + 1);
        alturas = container?.children?.map(
          node =>
            (node.box?.height ?? 0) +
            (node.box?.marginTop ?? 0) +
            (node.box?.marginBottom ?? 0)
        );
      }}
    >
      <Page size={PDF_A4} style={styles.page} wrap={false}>
        <View>
          <Cabecalho {...props} />
          {blocos.map((bloco, index) => <BlocoView key={index} bloco={bloco} />)}
        </View>
      </Page>
    </Document>
  ).toBlob();

  if (!alturas || alturas.length !== blocos.length + 1 || alturas.some(altura => !Number.isFinite(altura) || altura <= 0))
    throw new Error("Não foi possível medir os agendamentos para paginação.");
  const [cabecalho, ...dosBlocos] = alturas;
  return (
    <PDFAgenda
      {...props}
      folhas={distribuirBlocos(blocos, dosBlocos, ALTURA_UTIL - cabecalho, ALTURA_UTIL)}
    />
  );
}

function formatGeneratedAt(value: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

export function PDFAgenda({
  appointments,
  logo,
  background,
  filtro,
  generatedAt = new Date(),
  folhas,
}: PDFAgendaProps & { folhas: Bloco[][] }) {
  const generatedLabel = formatGeneratedAt(generatedAt);

  return (
    <Document title="Agenda" author="SGA App">
      {folhas.map((folha, pageIndex) => (
        <Page key={pageIndex} size={PDF_A4} style={styles.page}>
          {background && <Image src={background} style={pdfBackgroundStyle} fixed />}
          {pageIndex === 0 && <Cabecalho appointments={appointments} logo={logo} filtro={filtro} />}
          {folha.map((bloco, index) => <BlocoView key={index} bloco={bloco} />)}
          {!appointments.length && (
            <Text style={styles.empty}>Nenhum agendamento foi encontrado para os filtros selecionados.</Text>
          )}

          <View style={styles.footer} fixed>
            <Text>SGA App - Atualizado em {generatedLabel}</Text>
            <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
          </View>
        </Page>
      ))}
    </Document>
  );
}
