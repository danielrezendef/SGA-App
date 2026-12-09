CREATE TABLE `contrato_modelos` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`clausulas` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `contrato_modelos_id` PRIMARY KEY(`id`),
	CONSTRAINT `contrato_modelos_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `contrato_agendamentos` (
	`id` int AUTO_INCREMENT NOT NULL,
	`agendamentoId` int NOT NULL,
	`userId` int NOT NULL,
	`clausulas` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `contrato_agendamentos_id` PRIMARY KEY(`id`),
	CONSTRAINT `contrato_agendamentos_agendamentoId_unique` UNIQUE(`agendamentoId`)
);
--> statement-breakpoint
ALTER TABLE `contrato_agendamentos` ADD CONSTRAINT `contrato_agendamentos_agendamentoId_agendamentos_id_fk` FOREIGN KEY (`agendamentoId`) REFERENCES `agendamentos`(`id`) ON DELETE cascade ON UPDATE no action;
