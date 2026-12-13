# Final demonstration (10 min) and checkpoint questions

## Demo plan (Table 6 of the project description)

| Time | Segment | Who | What to do |
|---|---|---|---|
| 1 min | Problem statement | Mohamed Mahmoud | Pharmacy staff, stock levels, low-stock alerts, public product data with simulated stock/sales |
| 2 min | Architecture | Youssef | `docs/architecture.md` diagram: the four models + the hybrid |
| 4 min | Live system | Omar + Zeyad | Hybrid page (sidebar shows `Database <VM IP>`); Overview, then dispense one unit in Inventory and show the toast and the report; open last month's report and download the CSV; `kubectl scale deployment pharmacy-app --replicas=4`; `kubectl get pods` |
| 1 min | Self-healing | Omar | TA picks a Pod → `kubectl delete pod <name>` → `kubectl get pods -w` → page still works, data intact |
| 2 min | Results | Zeyad | Table 7 and the main conclusion |

Before the demo: VM running, `minikube start`, hybrid applied, `kubectl port-forward --address 0.0.0.0 service/pharmacy-app 8081:80` running, backup video ready.

## Questions every member should be able to answer

**Week 10 – VM and containers**
- *What is the role of the hypervisor?* It shares the physical CPU, memory and disk between virtual machines, so each guest OS thinks it has its own computer. We used it to run Ubuntu Server on our laptop.
- *What is the difference between an image and a container?* An image is the read-only package (code + Node.js + libraries), built from the Dockerfile. A container is a running instance of that image, with its own writable layer and process. One image → many containers.
- *Why does the data survive a container restart?* PostgreSQL writes to the volume `pharmacy-data`, which exists outside the container.
- *How does the app container find the DB container?* Both are on the network `pharmacy-net`; Docker's DNS resolves the name `pharmacy-db`.

**Week 11 – Kubernetes**
- *What replaced the deleted Pod?* The Deployment's ReplicaSet. It always compares actual Pods (1) to desired replicas (2) and creates the missing one.
- *What does the Service do?* It gives the app one stable name and address, and spreads requests over whichever app Pods are ready, even as Pods come and go.
- *Why 2 replicas?* If one Pod dies, the other keeps serving while it is replaced, so there is no downtime.
- *How did the cluster get our image?* `minikube image load pharmacy-app:1.0` copied the Stage 2 image into the cluster.

**Week 12 – Hybrid**
- *Why is the database on a virtual machine?* It is stateful: it needs a stable address and disk, and it should not be affected when Pods are deleted or scaled.
- *How does the application find it?* The Deployment sets `DB_HOST` to the VM's IP address; the password comes from the Secret `pharmacy-vm-db-secret`.
- *Why is the data still there after deleting the Pods?* The Pods never hold data. They only connect to PostgreSQL on the VM.

**General**
- *What is the smallest version that still works?* One page and one table: list medicines, change quantities, highlight low stock. The price, the report and the animations are extras built on the same two components.
- *Where does the data come from?* A public Kaggle dataset from an Egyptian online pharmacy (4,930 CSV rows; 4,929 unique products after skipping one duplicate name; names, prices in EGP and USD, stock status, collected 19 Nov 2024), in `app/data/drugs.csv`. `app/dataset.js` imports it into PostgreSQL the first time the app starts. Categories come from keywords in the names; exact quantities and the sales history are generated (consistent with the real stock status), because the dataset has no quantities or sales.
- *Why is the inventory paged on the server?* 4,929 rows are too many to send and draw at once. Search, filter and sort run as SQL (`WHERE`, `ORDER BY`, `LIMIT 50 OFFSET …`), so each request returns one page.
- *What stops two Kubernetes replicas from importing the data twice?* A PostgreSQL advisory lock (`pg_advisory_lock`): the replicas take turns, and the second one sees the import is already recorded in `app_meta`.
- *How is the monthly report calculated?* Every delivery and every dispensed unit is a row in `stock_movements` with its price at that moment. The report is SQL over that table for one month (sums per day, per medicine and per category), compared with the month before.
- *Why environment variables?* The same code and image run in all four models; only the settings change.
