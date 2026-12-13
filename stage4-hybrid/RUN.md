# Stage 4 – Hybrid: the three techniques together

| Technique | What runs there | Why it is placed there |
|---|---|---|
| **Virtual machine** (Stage 1) | PostgreSQL database | The data needs one stable, long-lived home with its own disk. It is not replicated and must survive anything that happens to the app. |
| **Container image** (Stage 2) | The web app, packaged as `pharmacy-app:1.0` | The same tested package runs everywhere with no installation steps. |
| **Kubernetes** (Stage 3) | The app as a Deployment with 2 replicas | The app is stateless, so the cluster can replace and scale it freely. |

```
Host browser ──► Service pharmacy-app ──► Pod app #1 ─┐
                 (minikube cluster)       Pod app #2 ─┴──► 192.168.157.10:5432  PostgreSQL on the Stage 1 VM
```

**Layout used.** The minikube cluster runs inside the same Ubuntu VM. This is the "accepted
alternative" in the project description (Section 3, Stage 4), so **agree it with your TA in Week 11**.
If the cluster runs on another machine instead, the steps are the same; only the allowed IP in step 1 changes.

## 1. Let the cluster reach the VM's database (on the VM)

PostgreSQL from Stage 1 listens only on localhost. Open it to the cluster's network only.

```bash
docker network inspect minikube --format '{{(index .IPAM.Config 0).Subnet}}'   # usually 192.168.49.0/24

sudo sed -i "s/^#\?listen_addresses.*/listen_addresses = '*'/" /etc/postgresql/16/main/postgresql.conf
echo "host pharmacy pharmacy 192.168.49.0/24 scram-sha-256" | sudo tee -a /etc/postgresql/16/main/pg_hba.conf
sudo systemctl restart postgresql
sudo ss -tlnp | grep 5432          # now 0.0.0.0:5432
```

If the cluster is on another machine, use that machine's IP instead, e.g. `192.168.157.30/32`.

## 2. Point the app at the VM

```bash
ip a                                         # note the VM IP, e.g. 192.168.157.10
nano stage4-hybrid/app-hybrid.yaml           # put that IP in DB_HOST

# the password of the Stage 1 database (the one in /etc/pharmacy.env)
kubectl create secret generic pharmacy-vm-db-secret --from-literal=DB_PASSWORD='the-stage-1-password'

# remove the in-cluster database from Stage 3, then deploy the hybrid app
kubectl delete -f stage3-kubernetes/postgres.yaml
kubectl apply -f stage4-hybrid/app-hybrid.yaml
kubectl rollout restart deployment pharmacy-app
kubectl get pods -l app=pharmacy-app -w      # 2/2 Running and READY 1/1; Ctrl+C
```

Check the connection from inside the cluster:

```bash
kubectl exec deploy/pharmacy-app -- node -e "fetch('http://localhost:3000/api/info').then(r=>r.json()).then(console.log)"
# { host: 'pharmacy-app-...', dbHost: '192.168.157.10' }
```

## 3. Open it

```bash
kubectl port-forward --address 0.0.0.0 service/pharmacy-app 8081:80
```

Host browser: `http://192.168.157.10:8081/`. The footer shows `database: 192.168.157.10`. The data is
the same as in Stage 1, because it is the same database.

## 4. Prove the data survives Pod deletion (checkpoint)

1. Add a medicine in the browser, e.g. `Hybrid Test`.
2. Delete **all** the app Pods:

```bash
kubectl delete pod -l app=pharmacy-app
kubectl get pods -l app=pharmacy-app -w      # two new Pods appear
```

3. Refresh the page (restart the port-forward if it stopped): `Hybrid Test` is still there.
4. Show it directly on the VM:

```bash
sudo -u postgres psql pharmacy -c "select name, quantity from medicines where name='Hybrid Test';"
```

The Pods hold no data; the data lives in PostgreSQL on the VM.

## Checkpoint questions (Week 12)

- **Why is the database on a virtual machine?** It is the stateful part. On a VM it has a fixed address and its own disk, and it is untouched when Pods are deleted, rescheduled or scaled.
- **How does the application find it?** Through the `DB_HOST` environment variable in the Deployment, which holds the VM's IP address. The password comes from a Kubernetes Secret.
