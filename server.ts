import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import nodemailer from "nodemailer";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Email Transporter (Lazy initialization)
  let transporter: nodemailer.Transporter | null = null;
  const getTransporter = () => {
    if (!transporter) {
      const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
      if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
        console.warn("SMTP configuration is missing. Emails will not be sent.");
        return null;
      }
      transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: parseInt(SMTP_PORT),
        secure: parseInt(SMTP_PORT) === 465,
        auth: {
          user: SMTP_USER,
          pass: SMTP_PASS,
        },
      });
    }
    return transporter;
  };

  app.use((req, res, next) => {
    console.log(`${req.method} ${req.url}`);
    next();
  });

  // Simple JSON-based database
  const DB_FILE = "db.json";
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({
      users: [],
      items: [],
      transactions: [],
      physical_verifications: [],
      audit_logs: []
    }, null, 2));
  }

  const getDB = () => JSON.parse(fs.readFileSync(DB_FILE, "utf-8"));
  const saveDB = (db: any) => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));

  // --- Auth API ---
  app.post("/api/auth/signup", (req, res) => {
    const { email, password, displayName, organizationName } = req.body;
    const db = getDB();
    if (db.users.find((u: any) => u.email === email)) {
      return res.status(400).json({ error: "User already exists" });
    }
    const newUser = {
      uid: Math.random().toString(36).substring(7),
      email,
      password, // In a real app, hash this!
      displayName,
      organizationName,
      role: email === "bishalkhanal01@gmail.com" ? "admin" : "accountant",
      createdAt: new Date().toISOString()
    };
    db.users.push(newUser);
    saveDB(db);
    const { password: _, ...userWithoutPassword } = newUser;
    res.json(userWithoutPassword);
  });

  app.post("/api/auth/login", (req, res) => {
    const { email, password } = req.body;
    const db = getDB();
    const user = db.users.find((u: any) => u.email === email && u.password === password);
    if (!user) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    const { password: _, ...userWithoutPassword } = user;
    res.json(userWithoutPassword);
  });

  app.post("/api/auth/forgot-password", async (req, res) => {
    const { email } = req.body;
    const db = getDB();
    const user = db.users.find((u: any) => u.email === email);
    if (!user) {
      return res.status(404).json({ error: "User with this email does not exist" });
    }

    const mailTransporter = getTransporter();
    if (!mailTransporter) {
      console.log(`Password reset requested for: ${email} (BUT SMTP NOT CONFIGURED)`);
      return res.json({ 
        success: true, 
        message: "Password reset link has been generated (but not sent via email as SMTP is not configured). Please contact support or check server logs." 
      });
    }

    // Generate a reset link (mock link for now)
    const resetLink = `${process.env.APP_URL || 'http://localhost:3000'}/reset-password?email=${encodeURIComponent(email)}`;

    try {
      await mailTransporter.sendMail({
        from: process.env.FROM_EMAIL || `"Inventory System Support" <${process.env.SMTP_USER}>`,
        to: email,
        subject: "Password Reset Request - Inventory Management System",
        html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; rounded: 12px;">
            <h2 style="color: #059669;">Password Reset Request</h2>
            <p>Hello,</p>
            <p>You requested to reset your password for the Inventory Management System. Click the button below to set a new password:</p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${resetLink}" style="background-color: #059669; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold;">Reset Password</a>
            </div>
            <p>If you did not request this, please ignore this email.</p>
            <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 20px 0;" />
            <p style="font-size: 12px; color: #6b7280;">
              Technical Support: 9847469737 | bishalkhanal01@gmail.com
            </p>
          </div>
        `,
      });
      console.log(`Password reset email sent to: ${email}`);
      res.json({ success: true, message: "Password reset link has been sent to your email." });
    } catch (error) {
      console.error("Failed to send email:", error);
      res.status(500).json({ error: "Failed to send reset email. Please try again later." });
    }
  });

  // --- Inventory API ---
  app.get("/api/items", (req, res) => {
    res.json(getDB().items);
  });

  app.post("/api/items", (req, res) => {
    const db = getDB();
    const newItem = { ...req.body, id: Math.random().toString(36).substring(7), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    db.items.push(newItem);
    saveDB(db);
    res.json(newItem);
  });

  app.patch("/api/items/:id", (req, res) => {
    const db = getDB();
    const index = db.items.findIndex((i: any) => i.id === req.params.id);
    if (index !== -1) {
      db.items[index] = { ...db.items[index], ...req.body, updatedAt: new Date().toISOString() };
      saveDB(db);
      res.json(db.items[index]);
    } else {
      res.status(404).json({ error: "Item not found" });
    }
  });

  app.delete("/api/items/:id", (req, res) => {
    const db = getDB();
    db.items = db.items.filter((i: any) => i.id !== req.params.id);
    saveDB(db);
    res.json({ success: true });
  });

  app.get("/api/transactions", (req, res) => {
    res.json(getDB().transactions);
  });

  app.post("/api/transactions", (req, res) => {
    const db = getDB();
    const newTransaction = { ...req.body, id: Math.random().toString(36).substring(7), createdAt: new Date().toISOString() };
    
    // Update stock
    const itemIndex = db.items.findIndex((i: any) => i.id === newTransaction.itemId);
    if (itemIndex !== -1) {
      const item = db.items[itemIndex];
      if (newTransaction.type === "GRN") {
        item.currentStock += newTransaction.quantity;
      } else {
        item.currentStock -= newTransaction.quantity;
      }
      item.updatedAt = new Date().toISOString();
    }

    db.transactions.push(newTransaction);
    saveDB(db);
    res.json(newTransaction);
  });

  app.patch("/api/transactions/:id", (req, res) => {
    const db = getDB();
    const index = db.transactions.findIndex((t: any) => t.id === req.params.id);
    if (index !== -1) {
      db.transactions[index] = { ...db.transactions[index], ...req.body };
      saveDB(db);
      res.json(db.transactions[index]);
    } else {
      res.status(404).json({ error: "Transaction not found" });
    }
  });

  app.delete("/api/transactions/:id", (req, res) => {
    const db = getDB();
    db.transactions = db.transactions.filter((t: any) => t.id !== req.params.id);
    saveDB(db);
    res.json({ success: true });
  });

  app.get("/api/physical_verifications", (req, res) => {
    res.json(getDB().physical_verifications);
  });

  app.post("/api/physical_verifications", (req, res) => {
    const db = getDB();
    const newPV = { ...req.body, id: Math.random().toString(36).substring(7), createdAt: new Date().toISOString() };
    db.physical_verifications.push(newPV);
    saveDB(db);
    res.json(newPV);
  });

  app.get("/api/audit_logs", (req, res) => {
    res.json(getDB().audit_logs);
  });

  app.post("/api/audit_logs", (req, res) => {
    const db = getDB();
    const newLog = { ...req.body, id: Math.random().toString(36).substring(7), createdAt: new Date().toISOString() };
    db.audit_logs.push(newLog);
    saveDB(db);
    res.json(newLog);
  });

  // Catch-all for /api routes to prevent falling through to Vite/SPA fallback
  app.all("/api/*", (req, res) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.url}` });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
