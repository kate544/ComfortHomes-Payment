import express from 'express';
import axios from 'axios';
import dotenv from 'dotenv';
import cors from 'cors';
import { Buffer } from 'buffer';

dotenv.config();
const app = express();


let payments = {}; 

app.use(cors({
  origin: 'https://kate544.github.io'
}));

app.use(express.json()); 


const getAccessToken = async (req, res, next) => {
    const auth = Buffer.from(`${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`).toString('base64');
    try {
        const response = await axios.get(process.env.AUTH_URL, {
            headers: { Authorization: `Basic ${auth}` }
        });
        req.access_token = response.data.access_token;
        next();
    } catch (error) {
        res.status(401).json({ error: 'M-Pesa Auth Failed' });
    }
};

app.post('/api/mpesa/stkpush', getAccessToken, async (req, res) => {
    const timestamp = new Date().toISOString().replace(/[-:T]/g, '').split('.')[0];
    const password = Buffer.from(`${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${timestamp}`).toString('base64');

    const payload = {
        BusinessShortCode: process.env.MPESA_SHORTCODE,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: req.body.amount,
        PartyA: req.body.phone,
        PartyB: process.env.MPESA_SHORTCODE,
        PhoneNumber: req.body.phone,
        CallBackURL: "https://comforthomes-payment.onrender.com/api/mpesa/callback",
        AccountReference: 'ComfortHomes',
        TransactionDesc: 'STK Push with Receipt'
    };

    try {
        const response = await axios.post(process.env.STK_PUSH_URL, payload, {
            headers: { Authorization: `Bearer ${req.access_token}` }
        });
        res.status(200).json(response.data);
    } catch (error) {
        console.error("STK Push Error:", error.response?.data || error.message);
        res.status(500).json({ error: 'STK Push Failed' });
    }
});

app.post('/api/mpesa/callback', (req, res) => {
    const callbackData = req.body.Body.stkCallback;
    const checkoutRequestID = callbackData.CheckoutRequestID;
    
    console.log("--- M-Pesa Callback Received ---");
    
    if (callbackData.ResultCode === 0) {
        const amount = callbackData.CallbackMetadata.Item.find(item => item.Name === 'Amount').Value;
        const transactionId = callbackData.CallbackMetadata.Item.find(item => item.Name === 'MpesaReceiptNumber').Value;
        const phone = callbackData.CallbackMetadata.Item.find(item => item.Name === 'PhoneNumber').Value;

        // Save data so frontend can download the receipt
        payments[checkoutRequestID] = {
            status: 'success',
            amount,
            transactionId,
            phone,
            date: new Date().toLocaleString()
        };
        console.log(`✅ Receipt stored for ID: ${transactionId}`);
    } else {
        payments[checkoutRequestID] = { status: 'failed', message: callbackData.ResultDesc };
        console.log(`❌ Payment Failed: ${callbackData.ResultDesc}`);
    }

    res.status(200).send("OK");
});

app.get('/api/mpesa/status/:id', (req, res) => {
    const id = req.params.id;
    if (payments[id]) {
        res.json(payments[id]);
    } else {
        res.json({ status: 'pending' });
    }
});

app.listen(5000, () => console.log("🚀 Backend running on port 5000"));
