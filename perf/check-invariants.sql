-- Contrôle des invariants §5.3 après un tir k6 (exécuter dans le conteneur db) :
--   docker compose exec -T db psql -U festival -d festival_rush < perf/check-invariants.sql
-- 1. 0 <= stock <= capacité et stock + Σ confirmées = capacité (attendu : ok = t partout)
SELECT e.id, e.capacity, e.available_stock,
       COALESCE(SUM(r.quantity) FILTER (WHERE r.status = 'CONFIRMED'), 0) AS confirmed_tickets,
       COUNT(r.id) FILTER (WHERE r.status = 'CONFIRMED') AS confirmed_reservations,
       e.available_stock BETWEEN 0 AND e.capacity
         AND e.available_stock + COALESCE(SUM(r.quantity) FILTER (WHERE r.status = 'CONFIRMED'), 0) = e.capacity AS ok
FROM events e LEFT JOIN reservations r ON r.event_id = e.id
GROUP BY e.id, e.capacity, e.available_stock ORDER BY e.id;
-- 2. Aucun client au-delà de 5 billets confirmés par événement (attendu : 0 ligne)
SELECT event_id, customer_id, SUM(quantity) AS tickets FROM reservations
WHERE status = 'CONFIRMED' GROUP BY event_id, customer_id HAVING SUM(quantity) > 5;
-- 3. Montants cohérents avec le calcul serveur (attendu : 0 ligne)
SELECT id FROM reservations
WHERE subtotal_cents <> unit_price_cents * quantity OR total_cents <> subtotal_cents - discount_cents OR total_cents < 0;
