ALTER TABLE `users`
  ADD `assinatura_status` enum('teste','ativa','cancelada','isenta') NOT NULL DEFAULT 'teste',
  ADD `assinatura_plano` enum('mensal','trimestral','semestral','anual'),
  ADD `assinatura_forma` enum('cartao_recorrente','avulso'),
  ADD `teste_ate` timestamp NULL,
  ADD `pago_ate` timestamp NULL,
  ADD `mp_preapproval_id` varchar(64);
--> statement-breakpoint
UPDATE `users` SET `assinatura_status` = 'isenta' WHERE `role` = 'admin';
--> statement-breakpoint
CREATE TABLE `pagamentos_assinatura` (
  `id` int AUTO_INCREMENT NOT NULL,
  `userId` int NOT NULL,
  `mp_payment_id` varchar(64) NOT NULL,
  `plano` enum('mensal','trimestral','semestral','anual') NOT NULL,
  `forma` enum('cartao_recorrente','avulso') NOT NULL,
  `metodo` varchar(40),
  `valor` decimal(10,2) NOT NULL,
  `pago_em` timestamp NOT NULL,
  `periodo_ate` timestamp NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `pagamentos_assinatura_id` PRIMARY KEY(`id`),
  CONSTRAINT `pagamentos_assinatura_mp_payment_id_unique` UNIQUE(`mp_payment_id`)
);
