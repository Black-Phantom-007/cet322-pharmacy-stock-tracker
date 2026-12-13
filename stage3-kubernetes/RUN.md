# Stage 3 – Kubernetes (minikube)

The app runs as a **Deployment with 2 replicas** behind a **Service**. Kubernetes replaces any
deleted Pod (self-healing), and one command scales it from 2 to 4 replicas.

```
                     ┌──────────────── minikube cluster ────────────────┐
Host browser ──► Service pharmacy-app ──► Pod app #1 ─┐
                     │                 └─► Pod app #2 ─┴─► Service postgres ──► Pod postgres ──► PVC
                     └──────────────────────────────────────────────────┘
```

Run on the same VM, with Docker installed (Stage 2). Free memory first: `docker rm -f pharmacy-app pharmacy-db`.

## 1. Install minikube and kubectl

```bash
curl -LO https://storage.googleapis.com/minikube/releases/latest/minikube-linux-amd64
sudo install minikube-linux-amd64 /usr/local/bin/minikube && rm minikube-linux-amd64

curl -LO "https://dl.k8s.io/release/$(curl -Ls https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
sudo install kubectl /usr/local/bin/kubectl && rm kubectl
```

## 2. Start the cluster

```bash
minikube start --driver=docker --cpus=2 --memory=2048
minikube addons enable metrics-server        # for "kubectl top" (memory measurements)
kubectl get nodes                             # minikube   Ready
```

## 3. Give the cluster the Stage 2 image

```bash
docker build -t pharmacy-app:1.0 ./app       # skip if already built in Stage 2
minikube image load pharmacy-app:1.0
minikube image ls | grep pharmacy
```

## 4. Password as a Secret (never in the repository)

```bash
kubectl create secret generic pharmacy-db-secret --from-literal=DB_PASSWORD='choose-a-password'
```

## 5. Deploy

```bash
kubectl apply -f stage3-kubernetes/postgres.yaml
kubectl apply -f stage3-kubernetes/app.yaml
kubectl get pods -w                    # wait until all are Running and READY 1/1, then Ctrl+C
kubectl get deployments,services,pvc
```

## 6. Open it from the host browser

The minikube network is only visible inside the VM, so forward a port of the VM to the Service:

```bash
kubectl port-forward --address 0.0.0.0 service/pharmacy-app 8081:80
```

Host browser: `http://192.168.157.10:8081/` (leave the command running; Ctrl+C stops it).

Inside the VM you can also call the Service directly; repeat it and the Pod name changes:

```bash
for i in 1 2 3 4 5 6; do curl -s http://$(minikube ip):30080/api/info; echo; done
```

## 7. Self-healing (checkpoint and demo)

```bash
kubectl get pods -l app=pharmacy-app
kubectl delete pod <one-of-the-app-pod-names>
kubectl get pods -l app=pharmacy-app -w      # a new Pod is created at once; Ctrl+C
```

The Deployment's ReplicaSet sees 1 Pod instead of 2 and creates a replacement. Meanwhile the
Service sends traffic to the remaining Pod, so the page keeps working.

## 8. Scaling 2 → 4 with one command

```bash
kubectl scale deployment pharmacy-app --replicas=4
kubectl get pods -l app=pharmacy-app
kubectl scale deployment pharmacy-app --replicas=2     # back to 2
```

## Useful commands

| Task | Command |
|---|---|
| Logs of all app Pods | `kubectl logs -l app=pharmacy-app --prefix` |
| Details / events of a Pod | `kubectl describe pod <name>` |
| Memory and CPU per Pod | `kubectl top pods` |
| Look at the data | `kubectl exec deploy/postgres -- psql -U pharmacy -d pharmacy -c "select * from medicines;"` |
| Stop the cluster (keeps it) | `minikube stop` |
| Delete everything | `minikube delete` |
