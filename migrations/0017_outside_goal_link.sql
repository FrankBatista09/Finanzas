-- FE Finance: un gasto fuera de presupuesto puede tomarse de una meta de ahorro (goal_id). La meta resta lo gastado
-- (shared/calc.ts goalProgress) mientras exista el gasto, así que borrarlo lo revierte. Solo se añade una columna
-- opcional: nada de lo que ya existe cambia. Sin FOREIGN KEY (SQLite no la admite al añadir una columna compuesta);
-- la API comprueba que la meta exista y deleteGoal se niega mientras algún gasto la use.
ALTER TABLE outside_expenses ADD COLUMN goal_id TEXT;
