ALTER TABLE `cobrancas`
  MODIFY COLUMN `formaPagamento` enum('pix','dinheiro','cartao_credito','cartao_debito','transferencia','boleto','parcelamento') NOT NULL;
--> statement-breakpoint
ALTER TABLE `cobrancas`
  ADD `parcelamento` json;
