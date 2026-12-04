# Hybrid Architecture (Stage 4)

## Design Overview
- **Virtual Machine:** PostgreSQL database runs on the Stage 1 VM. A database is stateful and requires stable storage, which suits a dedicated VM.
- **Containers:** The Node.js application uses the Stage 2 Docker image, making it portable and identical across environments.
- **Kubernetes:** The stateless application runs as a Deployment on the Stage 3 minikube cluster, which handles scaling, self-healing, and traffic routing.

## Connection
The Kubernetes app connects to the VM database using the `DB_HOST` environment variable set to the VM's IP address. No database runs inside the Kubernetes cluster in this stage.
