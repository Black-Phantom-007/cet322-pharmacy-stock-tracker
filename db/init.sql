-- Pharmacy Stock Tracker — schema and synthetic seed data
-- Synthetic medicine names and quantities only. No patient data.

CREATE TABLE medicines (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity >= 0),
    low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0)
);

INSERT INTO medicines (name, quantity, low_stock_threshold) VALUES
    ('Paracetamol 500 mg tablets', 42, 10),   -- normal, no highlight
    ('Ibuprofen 200 mg tablets', 8, 10),      -- LOW STOCK (below threshold)
    ('Amoxicillin 250 mg capsules', 25, 5),   -- normal
    ('Cetirizine 10 mg tablets', 0, 5),       -- LOW STOCK at zero (dispense must stop at 0)
    ('Vitamin D3 1000 IU capsules', 60, 15),  -- normal
    ('Salbutamol inhaler 100 mcg', 4, 4);     -- LOW STOCK (exactly at threshold)
