-- "Fotos e Assinaturas" vira "Assinaturas" (mesmo id: momentos já criados mantêm o próprio nome
-- e o histórico de sugestões de músicas). "Fotos" e "Entrada dos Padrinhos" passam a existir.
UPDATE `tipos_momento` SET `codigo` = 'ASSINATURAS', `nome` = 'Assinaturas'
  WHERE `codigo` = 'FOTOS_ASSINATURAS';
--> statement-breakpoint
INSERT INTO `tipos_momento` (`codigo`, `nome`, `ordemPadrao`) VALUES
  ('ENTRADA_PADRINHOS', 'Entrada dos Padrinhos', 2),
  ('FOTOS', 'Fotos', 9)
  ON DUPLICATE KEY UPDATE `codigo` = `codigo`;
--> statement-breakpoint
UPDATE `tipos_momento` SET `ordemPadrao` = CASE `codigo`
    WHEN 'ENTRADA_NOIVO' THEN 1
    WHEN 'ENTRADA_PADRINHOS' THEN 2
    WHEN 'ENTRADA_NOIVA' THEN 3
    WHEN 'SALMO' THEN 4
    WHEN 'ACLAMACAO' THEN 5
    WHEN 'ALIANCAS' THEN 6
    WHEN 'COMUNHAO' THEN 7
    WHEN 'ASSINATURAS' THEN 8
    WHEN 'FOTOS' THEN 9
    WHEN 'SAIDA_NOIVOS' THEN 10
    WHEN 'OUTRO' THEN 11
    ELSE `ordemPadrao`
  END;
