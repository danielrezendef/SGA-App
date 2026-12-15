-- O campo "cpf" passa a aceitar CPF ou CNPJ. O CNPJ formatado
-- (00.000.000/0000-00) tem 18 caracteres; o CPF formatado tem 14.
ALTER TABLE `cobrancas`
  MODIFY COLUMN `cpf` varchar(18) NOT NULL;
--> statement-breakpoint
ALTER TABLE `contratos`
  MODIFY COLUMN `cpf` varchar(18) NOT NULL;
