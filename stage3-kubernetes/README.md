# Stage 3 – Kubernetes Deployment

In Stage 3, the Pharmacy Stock Tracker runs on minikube. The Node.js app and PostgreSQL both run inside the Kubernetes cluster. The app Deployment keeps 2 replicas behind a NodePort Service. PostgreSQL uses a PVC and the `db-init` ConfigMap for first-time schema and seed data.

## Files

```text
stage3-kubernetes/
├── app-deployment.yaml
├── app-service.yaml
├── db-deployment.yaml
├── db-init-configmap.yaml
├── db-pvc.yaml
└── db-service.yaml
```

## Run

Build the Stage 2 image from the repo root:

```bash
docker build -t pharmacy-stock-tracker:stage2 -f stage2-containers/Dockerfile .
```

Start minikube and load the image:

```bash
minikube start --memory=2048mb
minikube image load pharmacy-stock-tracker:stage2
```

Apply storage and database initialization first, then the database, then the app:

```bash
kubectl apply -f stage3-kubernetes/db-pvc.yaml
kubectl apply -f stage3-kubernetes/db-init-configmap.yaml
kubectl apply -f stage3-kubernetes/db-deployment.yaml
kubectl apply -f stage3-kubernetes/db-service.yaml
kubectl apply -f stage3-kubernetes/app-deployment.yaml
kubectl apply -f stage3-kubernetes/app-service.yaml
```

The database Deployment mounts `db-init` at `/docker-entrypoint-initdb.d/init.sql`, so PostgreSQL creates the `medicines` table and synthetic seed rows on first start with an empty data volume. Manual SQL execution is only a fallback if the database volume already existed before the ConfigMap was added.

## Checks

```bash
kubectl get pods
kubectl get svc
minikube service pharmacy-app
```

Expected result: 2 app Pods and 1 DB Pod are Running; `pharmacy-app` is NodePort 30080; `db` is ClusterIP 5432; the stock page loads and low-stock rows are highlighted.

Self-healing check:

```bash
kubectl delete pod <ONE_PHARMACY_APP_POD_NAME>
kubectl get pods
```

Scaling check:

```bash
kubectl scale deployment pharmacy-app --replicas=4
kubectl get pods
kubectl scale deployment pharmacy-app --replicas=2
kubectl get pods
```

## Evidence

Screenshots are in `report/screenshots/`:

- `stage3-pods-services.jpg`
- `stage3-scaling-self-healing.jpg`
- `stage3-service-open.jpg`
- `stage3-app-low-stock.jpg`

Still to add before final submission: T1–T3 change screenshots and the full Kubernetes Table 7 measurements.
