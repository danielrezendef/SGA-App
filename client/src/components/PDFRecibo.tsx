import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Image,
} from "@react-pdf/renderer";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatDateSafe } from "@shared/dateUtils";
import { labelFormaPagamento, lerParcelamento } from "@shared/pagamento";
import { qualificacaoDocumento, rotuloDocumento } from "@shared/documento";
import { resolveDocumentLogo } from "@/lib/documentLogo";
import { PDF_COLORS as C, pdfBackgroundStyle, pdfStatusColors } from "@/lib/pdfTheme";
import {
  CLAUSULAS_PADRAO,
  TITULO_PADRAO,
  clausulasNumeradas,
  tituloDoContrato,
  tituloNaFrase,
  montarValoresCampos,
  trechosDaClausula,
  trechosDoValor,
  type ClausulaContrato,
  type ValoresCamposContrato,
} from "@shared/contratoClausulas";

export interface PDFReciboProps {
  logo?: string | null;
  /** Fundo suave do app (só no recibo; o contrato fica como está). */
  background?: string | null;
  tipoDocumento: "contrato" | "recibo";
  agendamento: {
    id: number;
    descricao: string;
    dataEvento: Date;
    horario: string;
    endereco: string;
    valorServico: number;
    status: string;
    /** Equipe do agendamento: no contrato sai só o instrumento ({formacao}). */
    equipe?: { instrumento: string; musico?: string }[] | null;
  };
  cobranca: {
    id: number;
    responsavel: string;
    cpf: string;
    endereco: string;
    valor: number;
    condicaoPagamento: string;
    formaPagamento: string;
    createdAt: Date;
    /** Entrada e parcelas salvas (JSON), quando a forma é "parcelamento". */
    parcelamento?: unknown;
  };
  nomeEmpresa: string;

  contratada: {
    nome: string;
    cpf: string;
    endereco: string;
    cidadeAssinatura: string;
    foro: string;
    dataAssinatura?: Date;
  };
  /** Cláusulas do contrato (cópia do agendamento ou modelo). Sem elas, as cláusulas padrão. */
  clausulas?: ClausulaContrato[];
}

const styles = StyleSheet.create({
  header: {
    marginBottom: 2,
  },
  page: {
  paddingTop: 15,
  paddingRight: 40,
  paddingBottom: 40,
  paddingLeft: 40,
  fontFamily: "Helvetica",
  backgroundColor: C.background,
  color: C.text,
},

logo: {
  width: 210,
  height: 100,
  objectFit: "contain",
  alignSelf: "flex-start",
  marginBottom: 4,
  marginLeft: 0,
},
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#8f6c35",
    marginBottom: 5,
  },
  subtitle: {
    fontSize: 11,
    color: "#76572f",
  },
  section: {
    marginBottom: 14,
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 6,
    borderRadius: 12,
    borderWidth: 0.7,
    borderColor: C.border,
    backgroundColor: C.card,
  },
  sectionTitle: {
    fontSize: 9,
    fontWeight: "bold",
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: C.accentDeep,
    marginBottom: 10,
    paddingBottom: 6,
    borderBottomWidth: 0.7,
    borderBottomColor: C.border,
  },
  row: {
    display: "flex",
    flexDirection: "row",
    marginBottom: 8,
  },
  label: {
    fontSize: 10,
    fontWeight: "bold",
    color: C.secondary,
    width: "30%",
  },
  value: {
    fontSize: 10,
    color: C.text,
    width: "70%",
  },
  twoColumn: {
    display: "flex",
    flexDirection: "row",
    gap: 20,
  },
  column: {
    flex: 1,
  },
  footer: {
    marginTop: 22,
    paddingTop: 14,
    borderTopWidth: 0.7,
    borderTopColor: C.sand,
    textAlign: "center",
    fontSize: 9,
    color: C.secondary,
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 9,
    borderWidth: 0.7,
    fontSize: 9,
    fontWeight: "bold",
  },
  totalSection: {
    marginTop: 6,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 0.7,
    borderColor: C.sand,
    backgroundColor: C.accentMist,
  },
  totalRow: {
    display: "flex",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  totalValue: {
    fontSize: 14,
    fontWeight: "bold",
    color: C.accentDeep,
  },

  // CONTRATO
  contractPage: {
    paddingTop: 42,
    paddingBottom: 42,
    paddingHorizontal: 52,
    backgroundColor: "#fbf7ef",
    fontFamily: "Helvetica",
  },
  contractTitle: {
    fontSize: 18,
    fontWeight: "bold",
    textAlign: "center",
    textTransform: "uppercase",
    marginBottom: 24,
    color: "#2b2018",
  },
  contractSectionTitle: {
    fontSize: 11,
    fontWeight: "bold",
    textTransform: "uppercase",
    marginTop: 12,
    marginBottom: 8,
    color: "#2b2018",
  },
  paragraph: {
    fontSize: 10.5,
    lineHeight: 1.6,
    textAlign: "justify",
    marginBottom: 10,
    color: "#2b2018",
  },
  clause: {
    fontSize: 10.5,
    lineHeight: 1.6,
    textAlign: "justify",
    marginBottom: 12,
    color: "#2b2018",
  },
  bold: {
    fontWeight: "bold",
  },
  dateText: {
    marginTop: 18,
    fontSize: 10.5,
    textAlign: "left",
    color: "#2b2018",
  },
  signaturesContainer: {
    marginTop: 34,
  },
  signatureRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 20,
  },
  signatureBlock: {
    width: "45%",
    alignItems: "center",
  },
  signatureLine: {
    width: "100%",
    borderTopWidth: 1,
    borderTopColor: "#5d4633",
    marginBottom: 6,
  },
  signatureName: {
    fontSize: 10,
    textAlign: "center",
    textTransform: "uppercase",
  },
  signatureRole: {
    fontSize: 9,
    textAlign: "center",
    marginTop: 2,
  },
  witnessContainer: {
    marginTop: 34,
  },
  witnessTitle: {
    fontSize: 11,
    fontWeight: "bold",
    marginBottom: 16,
    textTransform: "uppercase",
  },
  witnessBlock: {
    marginBottom: 22,
  },
  witnessLine: {
    width: "100%",
    borderTopWidth: 1,
    borderTopColor: "#5d4633",
    marginBottom: 5,
  },
  witnessText: {
    fontSize: 10,
    textTransform: "uppercase",
  },
  footerNoteTitle: {
    marginTop: 14,
    fontSize: 10,
    fontWeight: "bold",
  },
  footerNote: {
    marginTop: 4,
    fontSize: 9.5,
    lineHeight: 1.5,
    textAlign: "justify",
  },
});

// Mesmas cores das etiquetas de status da tela.
const getStatusColor = (status: string) => pdfStatusColors(status);

const getStatusLabel = (status: string) => {
  const labels: Record<string, string> = {
    orcamento: "Orçamento",
    confirmado: "Confirmado",
    concluido: "Concluído",
  };
  return labels[status] || status;
};

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
};

export const PDFRecibo: React.FC<PDFReciboProps> = ({
  tipoDocumento,
  logo,
  background,
  agendamento,
  cobranca,
  nomeEmpresa,
  contratada,
  clausulas,
}) => {
  const dataEmissao = new Date();
  const dataAssinatura = contratada.dataAssinatura || cobranca.createdAt || new Date();

  // Valores dos campos automáticos ({valor}, {data_evento}, ...) usados nas cláusulas.
  const valoresCampos: ValoresCamposContrato = montarValoresCampos({
    contratante: cobranca.responsavel,
    cpfContratante: cobranca.cpf,
    enderecoContratante: cobranca.endereco,
    contratada: contratada.nome,
    evento: agendamento.descricao,
    dataEvento: formatDateSafe(agendamento.dataEvento, "dd/MM/yyyy"),
    horario: agendamento.horario,
    local: agendamento.endereco,
    valor: cobranca.valor,
    formaPagamento: labelFormaPagamento(cobranca.formaPagamento),
    condicaoPagamento: cobranca.condicaoPagamento,
    foro: contratada.foro,
    equipe: agendamento.equipe,
    parcelamento: cobranca.formaPagamento === "parcelamento" ? lerParcelamento(cobranca.parcelamento) : null,
  });
  const clausulasDoContrato = clausulasNumeradas(clausulas ?? CLAUSULAS_PADRAO);
  // Título do modelo; o padrão mantém a quebra de linha original.
  const tituloContrato = tituloDoContrato(clausulas);

  return (
    <Document>
      {tipoDocumento === "recibo" && (
        <>
          {/* RECIBO */}
          <Page size="A4" style={styles.page}>
        {background && <Image src={background} style={pdfBackgroundStyle} fixed />}
        <View style={styles.header}>
          <Image style={styles.logo} src={resolveDocumentLogo(logo)} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Informações do Recibo</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Número:</Text>
            <Text style={styles.value}>#{cobranca.id}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Data de Emissão:</Text>
            <Text style={styles.value}>
              {format(dataEmissao, "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Status:</Text>
            <View style={[styles.statusBadge, getStatusColor(agendamento.status)]}>
              <Text>{getStatusLabel(agendamento.status)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Dados do Evento</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Descrição:</Text>
            <Text style={styles.value}>{agendamento.descricao}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Data do Evento:</Text>
            <Text style={styles.value}>
              {formatDateSafe(agendamento.dataEvento, "dd 'de' MMMM 'de' yyyy")}
            </Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Horário:</Text>
            <Text style={styles.value}>{agendamento.horario}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Local:</Text>
            <Text style={styles.value}>{agendamento.endereco}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Contratante</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Nome:</Text>
            <Text style={styles.value}>{cobranca.responsavel}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>{rotuloDocumento(cobranca.cpf)}:</Text>
            <Text style={styles.value}>{cobranca.cpf}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Endereço:</Text>
            <Text style={styles.value}>{cobranca.endereco}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Dados de Cobrança</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Valor Total:</Text>
            <Text style={styles.value}>{formatCurrency(cobranca.valor)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Forma de Pagamento:</Text>
            <Text style={styles.value}>{labelFormaPagamento(cobranca.formaPagamento)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Condição de Pagamento:</Text>
            <Text style={styles.value}>{cobranca.condicaoPagamento}</Text>
          </View>
        </View>

        <View style={styles.totalSection}>
          <View style={styles.totalRow}>
            <Text style={{ fontSize: 10, fontWeight: "bold", letterSpacing: 1.4, color: C.accentDeep }}>TOTAL A PAGAR</Text>
            <Text style={styles.totalValue}>{formatCurrency(cobranca.valor)}</Text>
          </View>
        </View>

        <View style={styles.footer}>
          <Text>
            Documento emitido em{" "}
            {format(dataEmissao, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
          </Text>
          <Text style={{ marginTop: 10 }}>
            Este recibo é válido como comprovante de cobrança do serviço.
          </Text>
        </View>
          </Page>
        </>
      )}

      {/* CONTRATO - PÁGINA 1 */}
      {tipoDocumento === "contrato" && (
        <>
          <Page size="A4" style={styles.contractPage}>
        <Text style={styles.contractTitle}>
          {tituloContrato === TITULO_PADRAO
            ? "CONTRATO DE PRESTAÇÃO DE\nSERVIÇOS MUSICAIS"
            : tituloContrato.toUpperCase()}
        </Text>

        <Text style={styles.contractSectionTitle}>
          IDENTIFICAÇÃO DAS PARTES CONTRATANTES
        </Text>

        <Text style={styles.paragraph}>
          <Text style={styles.bold}>CONTRATANTE:</Text>{" "}
          <Text style={styles.bold}>{cobranca.responsavel}</Text>, {qualificacaoDocumento(cobranca.cpf).inscricao}{" "}
          <Text style={styles.bold}>{cobranca.cpf}</Text>, {qualificacaoDocumento(cobranca.cpf).endereco}{" "}
          <Text style={styles.bold}>{cobranca.endereco}</Text>.
        </Text>

        <Text style={styles.paragraph}>
          <Text style={styles.bold}>CONTRATADA:</Text>{" "}
          <Text style={styles.bold}>{contratada.nome}</Text>, {qualificacaoDocumento(contratada.cpf).inscricao}{" "}
          <Text style={styles.bold}>{contratada.cpf}</Text>, {qualificacaoDocumento(contratada.cpf).endereco}{" "}
          <Text style={styles.bold}>{contratada.endereco}</Text>.
        </Text>

        <Text style={styles.paragraph}>
          As partes acima identificadas têm, entre si, justo e acertado o presente{" "}
          {tituloNaFrase(tituloContrato)}, que se regerá pelas cláusulas seguintes e pelas condições
          descritas neste instrumento.
        </Text>

        {/* Cláusulas editáveis (modelo do usuário ou cópia do agendamento), numeradas na ordem. */}
        {clausulasDoContrato.map(clausula => (
          <View key={clausula.id}>
            {clausula.secao.trim() !== "" && (
              <Text style={styles.contractSectionTitle} minPresenceAhead={40}>
                {clausula.secao.trim()}
              </Text>
            )}
            <Text style={styles.clause}>
              <Text style={styles.bold}>CLÁUSULA {clausula.numero}.</Text>{" "}
              {trechosDaClausula(clausula.texto.trim()).map((trecho, i) =>
                trecho.tipo === "campo" ? (
                  // O valor pode trazer só partes em negrito (**...**), como a frase do {pagamento}.
                  <Text key={i}>
                    {trechosDoValor(valoresCampos[trecho.chave]).map((parte, j) =>
                      parte.negrito ? (
                        <Text key={j} style={styles.bold}>
                          {parte.texto}
                        </Text>
                      ) : (
                        parte.texto
                      )
                    )}
                  </Text>
                ) : (
                  trecho.valor
                )
              )}
            </Text>
          </View>
        ))}

        {/* Data, assinaturas e nota ficam juntas (não quebram entre páginas). */}
        <View wrap={false}>
          <Text style={styles.dateText}>
            {contratada.cidadeAssinatura},{" "}
            {format(new Date(dataAssinatura), "dd 'de' MMMM 'de' yyyy", {
              locale: ptBR,
            })}
            .
          </Text>

          <View style={styles.signaturesContainer}>
            <View style={styles.signatureRow}>
              <View style={styles.signatureBlock}>
                <View style={styles.signatureLine} />
                <Text style={styles.signatureName}>{cobranca.responsavel}</Text>
                <Text style={styles.signatureRole}>CONTRATANTE</Text>
              </View>

              <View style={styles.signatureBlock}>
                <View style={styles.signatureLine} />
                <Text style={styles.signatureName}>{contratada.nome}</Text>
                <Text style={styles.signatureRole}>CONTRATADA</Text>
              </View>
            </View>
          </View>
          <Text style={styles.footerNoteTitle}>Nota</Text>
          <Text style={styles.footerNote}>
            Este contrato rege-se pelo disposto nos artigos 593 a 609 do Código Civil.
          </Text>
        </View>
          </Page>
        </>
      )}
    </Document>
  );
};
